UPDATE components SET specs=specs||'{"integratedGraphics":true,"threads":12,"tdp":65,"cache":18,"boostGHz":4.4}',source_url='https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html',source_name='Intel processor specifications'
WHERE id='i12400';
UPDATE components SET specs=specs||'{"integratedGraphics":true,"threads":12,"tdp":65}',source_url='https://www.amd.com/en/products/processors/laptop/ryzen/7000-series/amd-ryzen-5-7600.html',source_name='AMD processor specifications'
WHERE id='r7600';
UPDATE components SET specs=specs||'{"integratedGraphics":true,"threads":24,"tdp":65}',source_url='https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7900.html',source_name='AMD processor specifications'
WHERE id='r7900';
UPDATE components SET specs=specs||CASE WHEN id='r7700xt' THEN '{"vram":12,"memoryType":"GDDR6"}'::jsonb ELSE '{"vram":16,"memoryType":"GDDR6"}'::jsonb END,
 source_url='https://www.sapphiretech.com/en/radeon-matrix',source_name='Sapphire Radeon matrix' WHERE id IN ('r7700xt','r7600xt');
