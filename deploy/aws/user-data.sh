#!/bin/bash
# Script de inicialização (User data) da instância EC2 do site na AWS Academy (Amazon Linux 2023).
# Instala Docker e Git, baixa o código público do GitHub, monta a imagem do site e sobe na porta 80.
# A cada 5 minutos confere se a branch configurada recebeu commit novo e, se sim, monta e troca o container:
# o merge na main chega sozinho à AWS, sem guardar credenciais da AWS no GitHub.
#
# Voltar para uma versão anterior: edite REF em /etc/site.env (ex.: REF=v1.11.0) e rode
#   sudo systemctl start atualizar-site
set -euo pipefail

dnf install -y docker git
systemctl enable --now docker

# Memória extra (swap) para o build caber numa instância pequena.
if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo "/swapfile swap swap defaults 0 0" >> /etc/fstab
fi

cat > /etc/site.env <<'CONF'
REPOSITORIO=https://github.com/clinica-consulta/clinica-frontend.git
REF=main
VITE_API_URL=https://clinica-senai-api.onrender.com/api
CONF

cat > /usr/local/bin/atualizar-site.sh <<'SCRIPT'
#!/bin/bash
# Monta e implanta o site quando o commit da REF configurada muda.
set -uo pipefail
# Builder clássico: o pacote docker do Amazon Linux não traz o plugin buildx.
export DOCKER_BUILDKIT=0
source /etc/site.env
PASTA=/opt/site
if [ ! -d "$PASTA/.git" ]; then
  git clone --quiet "$REPOSITORIO" "$PASTA" || exit 1
fi
cd "$PASTA" || exit 1
git fetch --quiet --tags origin || exit 1
COMMIT=$(git rev-parse "origin/$REF" 2>/dev/null || git rev-parse "$REF^{commit}")
ATUAL=$(cat /var/lib/site-commit 2>/dev/null || echo nenhum)
if [ "$COMMIT" = "$ATUAL" ] && docker ps --format '{{.Names}}' | grep -qx site; then
  exit 0
fi
echo "Implantando $REF ($COMMIT)"
git checkout --quiet --force "$COMMIT"
VERSAO=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1)
if ! docker build -q -t "site:$COMMIT" \
     --build-arg VITE_API_URL="$VITE_API_URL" --build-arg VERSAO="$VERSAO" --build-arg GIT_COMMIT="$COMMIT" .; then
  echo "Build falhou; o container anterior continua no ar"; exit 1
fi
docker rm -f site > /dev/null 2>&1 || true
docker run -d --name site --restart unless-stopped -p 80:3000 "site:$COMMIT"
echo "$COMMIT" > /var/lib/site-commit
docker image prune -af --filter "until=24h" > /dev/null
echo "Site $VERSAO ($COMMIT) no ar"
SCRIPT
chmod +x /usr/local/bin/atualizar-site.sh

cat > /etc/systemd/system/atualizar-site.service <<'UNIT'
[Unit]
Description=Atualiza o site Gestão de Consultas a partir do GitHub
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/atualizar-site.sh
UNIT

cat > /etc/systemd/system/atualizar-site.timer <<'UNIT'
[Unit]
Description=Confere o GitHub a cada 5 minutos

[Timer]
OnBootSec=30s
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now atualizar-site.timer
/usr/local/bin/atualizar-site.sh
