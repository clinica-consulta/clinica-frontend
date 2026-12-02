# Publicar o site na AWS (AWS Academy Learner Lab)

O site roda numa instância **EC2** da AWS Academy, num container Docker. A imagem é montada e testada pelo GitHub Actions
(workflow **Imagem do site (AWS)**) e publicada no GitHub Container Registry (GHCR). A instância confere o GHCR a cada 5 minutos
e troca o container quando sai imagem nova. Assim o merge na `main` chega à AWS sozinho, sem guardar credenciais da AWS no GitHub
(as credenciais do Learner Lab expiram a cada sessão).

```mermaid
flowchart LR
    DEV[merge na main] --> GA[GitHub Actions<br/>build + smoke test]
    GA --> GHCR[(GHCR<br/>clinica-frontend:latest)]
    EC2[EC2 AWS Academy<br/>Docker · porta 80] -- a cada 5 min --> GHCR
    U[Usuário] -->|http://IP-elástico| EC2
    EC2 -->|HTTPS| API[API no Render<br/>+ MongoDB Atlas]
```

## Passo a passo (uma vez)

1. **Imagem pública no GHCR** (depois do primeiro merge na `main`, quando o workflow publicar a imagem):
   GitHub → organização **clinica-consulta** → *Packages* → **clinica-frontend** → *Package settings* → *Change visibility* → **Public**.
   Sem isso a EC2 não consegue baixar a imagem.
2. **Abrir o laboratório:** AWS Academy → curso → *Modules* → **Learner Lab** → *Start Lab* → esperar a bolinha ficar verde → clicar em **AWS**.
3. **Criar a instância:** *EC2 → Launch instance*:
   - Nome: `gestao-consultas-site`
   - Imagem: **Amazon Linux 2023**
   - Tipo: **t3.micro** (ou t2.micro)
   - Key pair: **vockey**
   - Rede: *Create security group* com **HTTP (80) de qualquer lugar** e **SSH (22)** de *My IP*
   - *Advanced details → IAM instance profile*: **LabInstanceProfile**
   - *Advanced details → User data*: colar todo o conteúdo de [`deploy/aws/user-data.sh`](../deploy/aws/user-data.sh)
   - *Launch instance*
4. **Endereço fixo:** *EC2 → Elastic IPs → Allocate* → *Actions → Associate* com a instância. Sem isso o IP muda quando o laboratório reinicia.
5. Em 2 a 3 minutos o site abre em `http://<IP elástico>`.
6. **Liberar o site na API:** no Render, serviço da API → *Environment* → em `CORS_ORIGIN` acrescentar `,http://<IP elástico>`
   (a lista é separada por vírgula; mantenha o endereço da Vercel se ela continuar como espelho). Se a AWS passar a ser o site
   principal, troque também `FRONTEND_URL` para `http://<IP elástico>` (links dos e-mails e retorno do pagamento).

## Conferir e operar

| Ação | Como |
|---|---|
| O site está no ar? | abrir `http://<IP elástico>`; no console, *EC2 → Instances → Status checks* |
| Ver os logs | *EC2 → Connect → EC2 Instance Connect* → `sudo docker logs --tail 50 site` |
| Ver as implantações | `journalctl -u atualizar-site --since today` |
| Forçar atualização agora | `sudo systemctl start atualizar-site` |
| Voltar para a versão anterior | `sudo sed -i 's/^TAG=.*/TAG=1.11.0/' /etc/site.env && sudo systemctl start atualizar-site` (e `TAG=latest` para voltar ao normal) |
| Qual versão está rodando | `sudo docker inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}} {{index .Config.Labels "org.opencontainers.image.revision"}}' site` |

## Limitações do Learner Lab

- A instância **para quando a sessão do laboratório termina** (cerca de 4 horas) e volta quando você clica em *Start Lab* de novo.
  O container sobe sozinho (`--restart unless-stopped`) e o Elastic IP mantém o mesmo endereço. **Antes de apresentar, abra o laboratório.**
- O site é servido em HTTP (sem domínio próprio não há certificado). A API continua em HTTPS no Render.
- O orçamento do laboratório é limitado: uma t3.micro custa cerca de US$ 0,01 por hora ligada.
