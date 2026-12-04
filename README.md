# Monitor de eventos climáticos · Niterói

Painel público com visão de Defesa Civil para Niterói e os municípios que podem apoiar (São Gonçalo, Maricá, Itaboraí e Rio de Janeiro).
Usa o mesmo layout e todas as camadas e funções do monitor estadual (o `site/` é uma cópia do estadual), com o mapa centrado em Niterói
e um módulo próprio (`site/nit.js`) com as camadas e abas de Niterói. Ao atualizar o estadual, copie `index.html`, `risk/` e `vel/`
e reaplique os ganchos marcados com `nit` no `index.html`.

**Niterói** (serviços públicos ArcGIS da Prefeitura): pluviômetros da SMDCG (1 h, 4 h, 24 h, 96 h, 30 dias), estágio operacional,
avisos e previsão da meteorologia da SMDCG, sirenes, pontos de apoio, NUDECs e alertas e trânsito do Waze.
**Vizinhos**: lidos do [monitor estadual](https://github.com/datrf/monitor-eventos-climaticos-rj) (CEMADEN, Alerta Rio, INMET,
CEMADEN-RJ, sirenes estaduais, INPE e quartéis do CBMERJ com tempo de deslocamento).
**Previsão, vento, calor e mar**: Open-Meteo.

O GitHub Actions roda `collector/collect.py` a cada 15 minutos e publica a pasta `site/` no GitHub Pages.
Se uma fonte falhar, o painel mantém o último dado obtido e mostra a falha na aba Fontes.

As referências de chuva usadas para destacar estações ficam em `collector/static/criterios.json` e são provisórias:
devem ser ajustadas aos gatilhos do protocolo de sirenes da SMDCG.

Painel de apoio à decisão. Não substitui os comunicados oficiais da Defesa Civil de Niterói. Não contém dados do Sisgeo.
