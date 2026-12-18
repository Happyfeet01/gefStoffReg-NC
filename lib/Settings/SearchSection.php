<?php
declare(strict_types=1);
namespace OCA\Gefahrstoffkataster\Settings;

use OCP\IURLGenerator;
use OCP\Settings\IIconSection;

final class SearchSection implements IIconSection {
    public function __construct(private IURLGenerator $urls) {}
    public function getID(): string { return 'gefahrstoffkataster'; }
    public function getName(): string { return 'Gefahrstoffkataster – Suche'; }
    public function getPriority(): int { return 65; }
    public function getIcon(): string { return $this->urls->imagePath('gefahrstoffkataster', 'app.svg'); }
}
