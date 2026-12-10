# Inicia o agente local e abre o painel no navegador.
# Requer só Python 3.10+ (nenhum pip install). Ctrl+C para parar.
Set-Location $PSScriptRoot
Start-Process "http://127.0.0.1:8765"
python server.py
