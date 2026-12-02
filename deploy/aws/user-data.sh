#!/bin/bash
# Script de inicialização (User data) da instância EC2 do site na AWS Academy (Amazon Linux 2023).
# Instala o Docker, sobe o site na porta 80 e cria uma verificação a cada 5 minutos que baixa a imagem
# nova do GitHub Container Registry e troca o container: o merge na main chega sozinho à AWS.
#
# Para voltar a uma versão anterior: edite TAG em /etc/site.env (ex.: TAG=1.11.0) e rode
#   sudo systemctl start atualizar-site
set -euo pipefail

dnf install -y docker
systemctl enable --now docker

cat > /etc/site.env <<'CONF'
IMAGEM=ghcr.io/clinica-consulta/clinica-frontend
TAG=latest
CONF

cat > /usr/local/bin/atualizar-site.sh <<'SCRIPT'
#!/bin/bash
# Baixa a imagem configurada em /etc/site.env e recria o container só quando ela mudou.
set -uo pipefail
source /etc/site.env
ALVO="$IMAGEM:$TAG"
ANTES=$(docker inspect -f '{{.Image}}' site 2>/dev/null || echo nenhum)
if ! docker pull -q "$ALVO" > /dev/null; then
  echo "Não consegui baixar $ALVO (a imagem é pública no GHCR?)"; exit 1
fi
DEPOIS=$(docker image inspect -f '{{.Id}}' "$ALVO")
if [ "$ANTES" != "$DEPOIS" ]; then
  echo "Implantando $ALVO ($DEPOIS)"
  docker rm -f site > /dev/null 2>&1 || true
  docker run -d --name site --restart unless-stopped -p 80:3000 "$ALVO"
  docker image prune -f > /dev/null
fi
SCRIPT
chmod +x /usr/local/bin/atualizar-site.sh

cat > /etc/systemd/system/atualizar-site.service <<'UNIT'
[Unit]
Description=Atualiza o container do site Gestão de Consultas
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/atualizar-site.sh
UNIT

cat > /etc/systemd/system/atualizar-site.timer <<'UNIT'
[Unit]
Description=Confere a imagem do site a cada 5 minutos

[Timer]
OnBootSec=30s
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now atualizar-site.timer
/usr/local/bin/atualizar-site.sh
