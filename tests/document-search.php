<?php
declare(strict_types=1);

namespace OCP\Http\Client {
    interface IClientService {}
}
namespace OCA\Gefahrstoffkataster\Service {
    require __DIR__.'/../lib/Service/DocumentSearch.php';

    function verify(bool $ok): void {
        if (!$ok) throw new \RuntimeException('Search regression');
    }
    class ApiKeyService {
        public string $engine='manual';
        public function preferences(): array {return ['engine'=>$this->engine,'country'=>'DE','language'=>'de'];}
        public function searxEndpoint(): string {return 'http://127.0.0.1:8000/search';}
        public function hasPersonalKey(string $provider): bool {return true;}
        public function getKey(string $provider): string {return 'example';}
    }
    class FakeClient implements \OCP\Http\Client\IClientService {
        public int $calls=0;
        public int $status=200;
        public array $data=[];
        public string $url='';
        public array $options=[];
        public function newClient(): self {return $this;}
        public function get(string $url,array $options): self {
            $this->calls++;
            $this->url=$url;
            $this->options=$options;
            return $this;
        }
        public function post(string $url,array $options): self {return $this->get($url,$options);}
        public function getStatusCode(): int {return $this->status;}
        public function getBody(): string {return json_encode($this->data,JSON_THROW_ON_ERROR);}
    }
    $client=new FakeClient();
    $prefs=new ApiKeyService();
    $search=new DocumentSearch($client,$prefs);
    $fail=static function(int $code) use ($search): void {
        try {$search->find('Test','','sds');}
        catch (\DomainException $e) {verify($e->getCode()===$code);return;}
        throw new \RuntimeException('Expected error');
    };
    $fail(400);
    verify($client->calls===0);
    verify(!DocumentSearch::validEndpoint('http://localhost/search',false));
    verify(!DocumentSearch::validEndpoint('https://user@example.com/search',true));
    verify(!DocumentSearch::validEndpoint('https://example.com/search?url=x',true));
    verify(DocumentSearch::validEndpoint('https://example.com/search',false));
    $prefs->engine='searx_ai';
    $client->status=429;
    $fail(429);
    verify($client->calls===1 && str_contains(DocumentSearch::httpError('SearXNG',429),'429'));
    $client->status=403;
    $fail(403);
    $client->status=200;
    $fail(502);
    $good=['title'=>'Original','url'=>'https://example.org/a.pdf'];
    $client->data=['results'=>[$good,$good,['url'=>'javascript:void(0)']]];
    $prefs->engine='searxng';
    verify(count($search->find('Test','','pmb'))===1);
    verify(str_contains($client->url,'Produktdatenblatt') && $client->options['allow_redirects']===false);
    $prefs->engine='brave';
    $client->data=['web'=>['results'=>[$good]]];
    verify(count($search->find('Test','','product'))===1);
    verify(isset($client->options['headers']['X-Subscription-Token']) && !isset($client->options['nextcloud']));
    $prefs->engine='openai';
    $fail(502);
    $client->data=['output'=>[['type'=>'web_search_call','status'=>'completed'],
        ['type'=>'message','content'=>[['text'=>'https://example.org/untrusted','annotations'=>[$good+['type'=>'url_citation']]]]]]];
    verify(array_column($search->find('Test','','sds'),'url')===[$good['url']]);
    verify(!isset($client->options['nextcloud']) && str_contains($client->options['body'],'web_search'));
    echo "Document search OK\n";
}
