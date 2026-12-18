<?php
declare(strict_types=1);

namespace OCA\Gefahrstoffkataster\Controller;

use OCA\Gefahrstoffkataster\Service\AccessPolicy;
use OCA\Gefahrstoffkataster\Service\SdsDownloader;
use OCA\Gefahrstoffkataster\Service\SiteRegister;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\Files\Folder;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Http\Client\IClientService;
use OCP\Security\IRemoteHostValidator;

final class ArchiveController extends Controller {
    private const APP = 'gefahrstoffkataster';
    private const TYPES = ['sds'=>'Sicherheitsdatenblätter', 'link'=>'Sicherheitsdatenblätter', 'pmb'=>'Produktdatenblätter'];

    public function __construct(
        string $appName, IRequest $request, private AccessPolicy $access,
        private IUserSession $session, private IConfig $config,
        private IRootFolder $root, private IAppData $appData,
        private IDBConnection $db, private IClientService $clients,
        private IRemoteHostValidator $hosts,
    ) {
        parent::__construct($appName,$request);
    }

    private function folder(Folder $parent, string $name, string $uid): Folder {
        $node = $parent->nodeExists($name) ? $parent->get($name) : $parent->newFolder($name);
        if (!$node instanceof Folder || $node->getOwner()?->getUID() !== $uid ||
            $node->getMountPoint()->getMountPoint() !== $parent->getMountPoint()->getMountPoint()) {
            throw new \RuntimeException('Bitte einen eigenen lokalen Ordner verwenden.');
        }
        return $node;
    }

    private function base(string $uid, bool $initialize): Folder {
        $home = $this->root->getUserFolder($uid);
        $name = 'Gefahrstoffkataster';
        $id = $this->config->getUserValue($uid,self::APP,'archive_folder','');
        if ($id === '' && $home->nodeExists($name)) {
            throw new \RuntimeException('Gefahrstoffkataster existiert bereits. Bitte den vorhandenen Ordner zuerst umbenennen.');
        }
        if ((!$initialize && $id === '') || ($id !== '' && !$home->nodeExists($name))) {
            throw new \RuntimeException('Ablageordner fehlt. Bitte den ursprünglichen Ordner wiederherstellen.');
        }
        $folder = $this->folder($home,$name,$uid);
        if ($id === '') {
            $this->config->setUserValue($uid,self::APP,'archive_folder',(string)$folder->getId());
        } elseif ($id !== (string)$folder->getId()) {
            throw new \RuntimeException('Ablageordner wurde ersetzt.');
        }
        return $folder;
    }

    public static function label(string $text): string {
        $clean = preg_replace('/[^\p{L}\p{N} ()_.,+-]+/u','-', $text) ?? '';
        return trim(mb_substr($clean,0,45),' .-') ?: 'Dokument';
    }

    private function pdf(int $id, string $kind, array $product): string {
        if ($kind === 'sds') {
            $q = $this->db->getQueryBuilder();
            $file = $q->select('storage_name')->from('gsk_file')
                ->where($q->expr()->eq('product_id',$q->createNamedParameter($id)))
                ->andWhere($q->expr()->eq('kind',$q->createNamedParameter('sds')))
                ->orderBy('id','DESC')->setMaxResults(1)->executeQuery()->fetchAssociative()['storage_name'] ?? null;
            if ($file) {
                $bytes = $this->appData->getFolder('documents')->getFile($file)->getContent();
                if (!str_starts_with($bytes,'%PDF-') || strlen($bytes)>15728640 ||
                    (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)!=='application/pdf') {
                    throw new \RuntimeException('Ungültige PDF-Datei.');
                }
                return $bytes;
            }
        }
        $url = $product[$kind==='pmb'?'pmb_url':'sds_url'] ?? '';
        if ($url === '') throw new \RuntimeException('Kein Dokument hinterlegt.');
        return (new SdsDownloader($this->clients,$this->hosts))->download($url);
    }

    #[NoAdminRequired]
    public function documents(): DataResponse {
        if (!$this->access->canManage()) return new DataResponse(['error'=>'Kein Zugriff.'],403);
        $uid = $this->session->getUser()->getUID();
        try {
            $input = json_decode((string)$this->request->getParam('payload'),true,8,JSON_THROW_ON_ERROR);
            $action = $input['action'] ?? '';
            $enabled = $this->config->getUserValue($uid,self::APP,'archive_enabled','0')==='1';
            if ($action === 'enable' || $action === 'disable') {
                $enabled = $action === 'enable';
                if ($enabled) $this->base($uid,true);
                $this->config->setUserValue($uid,self::APP,'archive_enabled',$enabled?'1':'0');
                return new DataResponse(['enabled'=>$enabled]);
            }
            if ($action === 'status') return new DataResponse(['enabled'=>$enabled]);
            $id = $input['id'] ?? null;
            $kind = $input['kind'] ?? '';
            if (!$enabled || $action!=='store' || !is_int($id) || $id<1 || !isset(self::TYPES[$kind])) {
                return new DataResponse(['error'=>'Ablage deaktiviert oder ungültiger Auftrag.'],400);
            }
            $base = $this->base($uid,false);
            $register = (new SiteRegister($this->db))->read();
            $sites = [];
            foreach ($register['rows'] as $row) {
                if ($row['product']===$id && $row['site']!=='' && in_array($row['site'],$register['sites'],true)) {
                    $sites[] = $row['site'];
                }
            }
            if (!$sites) return new DataResponse(['error'=>'Keine Standortzuordnung.'],409);
            $q = $this->db->getQueryBuilder();
            $json = $q->select('details')->from('gsk_product')
                ->where($q->expr()->eq('id',$q->createNamedParameter($id)))->executeQuery()->fetchAssociative()['details'] ?? null;
            if (!$json) return new DataResponse(['error'=>'Produkt fehlt.'],404);
            $product = json_decode($json,true,32,JSON_THROW_ON_ERROR);
            $bytes = $this->pdf($id,$kind,$product);
            $filename = self::label($product['name']).' - '.$id.' - '.substr(hash('sha256',$bytes),0,16).'.pdf';
            $created = $existing = 0;
            foreach (array_unique($sites) as $site) {
                $name = self::label($site);
                if ($name !== $site) $name .= ' - '.substr(hash('sha256',$site),0,10);
                $folder = $this->folder($this->folder($base,$name,$uid),self::TYPES[$kind],$uid);
                if ($folder->nodeExists($filename)) {
                    $existing++;
                    continue;
                }
                $folder->newFile($filename,$bytes);
                $created++;
            }
            return new DataResponse(['created'=>$created,'existing'=>$existing]);
        } catch (\Throwable $e) {
            $reason = $e::class === \RuntimeException::class && in_array($action??'',['enable','disable'],true)
                ? $e->getMessage() : 'PDF oder Ordner nicht verfügbar. Direktlink, Rechte und Speicherplatz prüfen.';
            return new DataResponse(['error'=>$reason],400);
        }
    }
}
