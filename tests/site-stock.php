<?php
declare(strict_types=1);
use OCA\Gefahrstoffkataster\Service\SiteRegister;
require_once __DIR__.'/../lib/Service/SiteRegister.php';
$row = ['product'=>1,'name'=>'Citro','site'=>'FB Flieden','location'=>'Technik','stockPlace'=>'7'];
$data = SiteRegister::validate(['sites'=>['FB Flieden','HB Schlüchtern'],'rows'=>[$row]], [1=>true]);
$data['revision'] = 3;
$input = ['site'=>'FB Flieden','siteRevision'=>3,'expectedPacks'=>2];
$places = [['id'=>7,'name'=>'Technik']];
SiteRegister::checkBooking($data,$input,$places,1,7,2000);
$shared = $data;
$shared['rows'][] = ['site'=>'HB Schlüchtern'] + $row;
foreach ([[$shared,$input],[$data,['siteRevision'=>2]+$input],[$data,['expectedPacks'=>9]+$input],
    [$data,['site'=>'HB Schlüchtern']+$input], [['rows'=>[$row,$row]]+$data,$input]] as [$reg,$request]) {
    try {
        SiteRegister::checkBooking($reg,$request,$places,1,7,2000);
        throw new RuntimeException('Unsichere Zuordnung');
    } catch (InvalidArgumentException $expected) {}
}
echo "Buchungsschutz OK\n";
