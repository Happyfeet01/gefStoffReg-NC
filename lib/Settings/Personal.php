<?php
declare(strict_types=1);
namespace OCA\Gefahrstoffkataster\Settings;

use OCA\Gefahrstoffkataster\Service\ApiKeyService;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\Settings\ISettings;
use OCP\Util;

class Personal implements ISettings {
    public function __construct(private ApiKeyService $keys) {}
    public function getForm(): TemplateResponse {
        Util::addStyle('gefahrstoffkataster', 'settings');
        Util::addScript('gefahrstoffkataster', 'settings');
        return new TemplateResponse('gefahrstoffkataster', 'settings', ['search'=>$this->keys->preferences(), 'claude'=>$this->keys->hasPersonalKey('claude'), 'brave'=>$this->keys->hasPersonalKey('brave'), 'searx'=>$this->keys->searxEndpoint()!=='', 'provider' => $this->keys->getProvider(), 'openai' => $this->keys->hasPersonalKey('openai'), 'mistral' => $this->keys->hasPersonalKey('mistral')]);
    }
    public function getSection(): string { return 'gefahrstoffkataster'; }
    public function getPriority(): int { return 50; }
}
