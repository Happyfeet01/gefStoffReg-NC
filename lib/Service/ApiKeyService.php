<?php
declare(strict_types=1);
namespace OCA\Gefahrstoffkataster\Service;

use OCP\IConfig;
use OCP\IUserSession;
use OCP\Security\ICrypto;

class ApiKeyService {
    private const APP = 'gefahrstoffkataster';
    public function __construct(private IConfig $config, private IUserSession $session, private ICrypto $crypto) {}
    private function uid(): string {
        $user = $this->session->getUser();
        if ($user === null) throw new \RuntimeException('Anmeldung erforderlich.');
        return $user->getUID();
    }
    public function getProvider(): string {
        return $this->config->getUserValue($this->uid(), self::APP, 'provider', 'openai') === 'mistral' ? 'mistral' : 'openai';
    }
    public function setProvider(string $provider): void {
        if (!in_array($provider, ['openai', 'mistral'], true)) throw new \InvalidArgumentException();
        $this->config->setUserValue($this->uid(), self::APP, 'provider', $provider);
    }
    public function hasPersonalKey(string $provider = 'openai'): bool {
        return $this->config->getUserValue($this->uid(), self::APP, $provider . '_key', '') !== '';
    }
    public function save(string $key, string $provider = 'openai'): void {
        $this->config->setUserValue($this->uid(), self::APP, $provider . '_key', $this->crypto->encrypt($key));
    }
    public function delete(string $provider = 'openai'): void {
        $this->config->deleteUserValue($this->uid(), self::APP, $provider . '_key');
    }
    public function preferences(): array {
        $raw = $this->config->getUserValue($this->uid(),self::APP,'search_v1','{}');
        $settings = json_decode($raw,true);
        return (is_array($settings)?$settings:[]) + [
            'engine'=>'manual','browser'=>'duckduckgo','language'=>'de','country'=>'DE','browserUrl'=>'',
        ];
    }

    public function saveSearch(array $input): void {
        $data = [];
        foreach ([
            'engine'=>['manual','searxng','searx_ai','brave','openai'],
            'browser'=>['duckduckgo','google','bing','startpage','custom'],
            'language'=>['de','en'],'country'=>['DE','AT','CH','GB','US'],
        ] as $field=>$allowed) {
            if (!in_array($input[$field]??null,$allowed,true)) throw new \InvalidArgumentException('Ungültige Suchoption.');
            $data[$field]=$input[$field];
        }
        $address=trim((string)($input['browserUrl']??''));
        if ($data['browser']==='custom' || $address!=='') {
            if (!DocumentSearch::validEndpoint($address,false)) throw new \InvalidArgumentException('Für die Browsersuche eine HTTPS-Adresse mit /search ohne Parameter angeben.');
        }
        $data['browserUrl']=$address;
        $key=trim((string)($input['braveKey']??''));
        if ($key!=='' && !preg_match('/^[!-~]{8,512}$/D',$key)) throw new \InvalidArgumentException('Ungültiges Brave-Schlüsselformat.');
        if ($key!=='') $this->save($key,'brave');
        elseif (($input['deleteBrave']??false)===true) $this->delete('brave');
        $this->config->setUserValue($this->uid(),self::APP,'search_v1',json_encode($data,JSON_THROW_ON_ERROR));
    }

    public function searxEndpoint(): string {
        return trim($this->config->getSystemValueString('gefahrstoffkataster_searxng_url',''));
    }

    public function getKey(?string $selected=null): string {
        $provider = $selected ?? $this->getProvider();
        $encrypted = $this->config->getUserValue($this->uid(), self::APP, $provider . '_key', '');
        if ($encrypted !== '') return $this->crypto->decrypt($encrypted);
        if ($provider !== 'openai') return '';
        $key = trim((string)(getenv('GSK_OPENAI_API_KEY') ?: ''));
        $file = '/etc/nextcloud/gefahrstoffkataster-openai.key';
        if ($key === '' && is_readable($file)) $key = trim((string)file_get_contents($file));
        return $key;
    }
}

