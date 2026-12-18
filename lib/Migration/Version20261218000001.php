<?php
declare(strict_types=1);
namespace OCA\Gefahrstoffkataster\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

final class Version20261218000001 extends SimpleMigrationStep {
    public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
        $schema = $schemaClosure();
        if ($schema->hasTable('gsk_sites')) return null;
        $table = $schema->createTable('gsk_sites');
        $table->addColumn('id', 'integer', ['notnull' => true]);
        $table->addColumn('revision', 'integer', ['notnull' => true]);
        $table->addColumn('register_data', 'text', ['notnull' => true, 'length' => 16777215]);
        $table->setPrimaryKey(['id']);
        return $schema;
    }
}
