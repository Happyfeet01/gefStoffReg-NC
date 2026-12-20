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
            foreach (['name','supplier','purpose','site','raw','location','quantity','note','ean','maker','article','ufi','pack','sourceLocation','stockPlace'] as $field) {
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

    public static function checkBooking(array $data, array $input, array $locations, int $pid, int $lid, int $before): void {
        $site = $input['site'] ?? '';
        $expected = $input['expectedPacks'] ?? null;
        if (!$site || !in_array($site, $data['sites'], true) || ($input['siteRevision'] ?? null) !== $data['revision']
            || !is_numeric($expected) || (int)round((float)$expected * 1000) !== $before) {
            throw new \InvalidArgumentException('Standort oder Bestand geändert. Bitte neu laden.');
        }
        $key = static fn(string $s): string => mb_strtolower(preg_replace('/\s+/u', ' ', trim($s)));
        $names = array_column($locations, 'name', 'id');
        $name = $key($names[$lid] ?? '');
        if ($name === '' || count(array_keys(array_map($key, $names), $name, true)) !== 1) {
            throw new \InvalidArgumentException('Lagerort nicht eindeutig.');
        }
        foreach ($data['sites'] as $other) {
            if ($other !== $site && $key($other) === $name) {
                throw new \InvalidArgumentException('Lagerort gehört zu einem anderen Standort.');
            }
        }
        $matches = 0;
        foreach ($data['rows'] as $row) {
            if ($key($row['location'] ?? '') !== $name) continue;
            if ($row['site'] !== $site) throw new \InvalidArgumentException('Standort nicht eindeutig.');
            if ($row['product'] !== $pid) continue;
            if (($row['stockPlace'] ?? '') !== (string)$lid) {
                throw new \InvalidArgumentException('Buchungsort nicht bestätigt.');
            }
            $matches++;
        }
        if ($matches !== 1) throw new \InvalidArgumentException('Produktzuordnung nicht eindeutig.');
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
