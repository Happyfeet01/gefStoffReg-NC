<?php
declare(strict_types=1);
namespace OCA\Gefahrstoffkataster\Service;

use OCP\IDBConnection;

final class SiteRegister {
    public function __construct(private IDBConnection $db) {}

    public function read(): array {
        $q = $this->db->getQueryBuilder();
        $result = $q->select('*')->from('gsk_sites')->executeQuery();
        $row = $result->fetch();
        $result->closeCursor();
        if (!$row) return ['revision'=>0, 'sites'=>[], 'rows'=>[], 'links'=>[]];
        return ['revision'=>(int)$row['revision']] + json_decode($row['register_data'], true, 16, JSON_THROW_ON_ERROR);
    }

    private static function label(mixed $value, int $max = 240): string {
        if (!is_string($value) || mb_strlen($value) > $max || str_contains($value, "\0")) {
            throw new \InvalidArgumentException('Ungültiger oder zu langer Zellwert.');
        }
        return trim($value);
    }

    public static function validate(array $data, array $productIds): array {
        $sites = $data['sites'] ?? null;
        $rows = $data['rows'] ?? null;
        if (!is_array($sites) || !array_is_list($sites) || !$sites || count($sites)>64 ||
            !is_array($rows) || !array_is_list($rows) || count($rows)>3000) {
            throw new \InvalidArgumentException('Maximal 64 Standorte und 3000 Einträge.');
        }
        $seen = [];
        foreach ($sites as $site) {
            $key = mb_strtolower(self::label($site, 100));
            if ($key === '' || isset($seen[$key]) || trim($site)!==$site) {
                throw new \InvalidArgumentException('Standort fehlt oder ist doppelt.');
            }
            $seen[$key] = true;
        }
        $items = [];
        foreach ($rows as $item) {
            $clean = [];
            foreach (['name','supplier','purpose','site','raw','location','quantity','note','ean','maker','article','ufi','pack','sourceLocation'] as $field) {
                $clean[$field] = self::label($item[$field] ?? '');
            }
            $id = $item['product'] ?? 0;
            if ($clean['name']==='' || ($clean['site']!=='' && !in_array($clean['site'],$sites,true))
                || !is_int($id) || ($id!==0 && !isset($productIds[$id]))) {
                throw new \InvalidArgumentException('Produkt oder Standort ungültig.');
            }
            $items[] = $clean + ['product'=>$id];
        }
        return ['sites'=>$sites,'rows'=>$items];
    }

    // One atomic compare-and-swap for the entire import, including empty sites.
    public function write(int $revision, array $data): void {
        unset($data['revision']);
        $json = json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        if (strlen($json)>1500000) throw new \InvalidArgumentException('Register zu groß.');
        $q = $this->db->getQueryBuilder();
        if ($revision === 0) {
            $q->insert('gsk_sites')->values([
                'id'=>$q->createNamedParameter(1),
                'revision'=>$q->createNamedParameter(1),
                'register_data'=>$q->createNamedParameter($json),
            ]);
        } else {
            $q->update('gsk_sites')->set('register_data',$q->createNamedParameter($json))
                ->set('revision',$q->createNamedParameter($revision+1))
                ->where($q->expr()->eq('id',$q->createNamedParameter(1)))
                ->andWhere($q->expr()->eq('revision',$q->createNamedParameter($revision)));
        }
        if ($q->executeStatement()!==1) throw new \RuntimeException('Versionskonflikt');
    }
}
