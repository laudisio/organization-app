# Guia Passo a Passo de Implantação na AWS (Amplify + SAM)

Este guia foi escrito para você executar diretamente no **Console da AWS** e no **AWS CloudShell** (sem precisar instalar AWS CLI ou SAM no seu computador).

---

## Pré-requisitos manuais na sua conta AWS

1. Conta AWS ativa (região recomendada: **`us-east-1` — Norte da Virgínia**, por ter todos os serviços com menor latência para Amplify/SES e documentação padrão).
2. Este repositório conectado ao seu GitHub (`laudisio/organization-app`).

---

## Passo 1 — Verificar seu e-mail no Amazon SES

O Amazon SES exige que o e-mail remetente seja verificado antes de enviar qualquer mensagem.

> **Sobre o modo Sandbox do Amazon SES:** contas novas começam no *SES Sandbox*, que permite enviar e-mails **somente** para endereços verificados (limite inicial de 200 e-mails/dia). Como este aplicativo é de **uso exclusivo de 1 pessoa**, basta verificar `rafalau2202@gmail.com` — você **não precisa** pedir saída do Sandbox para receber seus lembretes e relatórios semanais!

1. No Console da AWS, selecione a região **Norte da Virgínia (`us-east-1`)** no canto superior direito.
2. Pesquise por **Amazon Simple Email Service (SES)** e abra o serviço.
3. No menu esquerdo, clique em **Identities** (Identidades) → **Create identity**.
4. Selecione **Email address**, digite `rafalau2202@gmail.com` e clique em **Create identity**.
5. Abra sua caixa de entrada do Gmail e clique no **link de verificação** enviado pela Amazon Web Services.
6. Volte ao console do SES e confirme que o status está como **Verified**.

---

## Passo 2 — Implantar o backend (Cognito, DynamoDB, API, EventBridge e Lambdas) pelo AWS CloudShell

1. No topo do Console da AWS, clique no ícone do **CloudShell** (`>_`).
2. Aguarde o terminal abrir e execute os comandos abaixo (copie e cole):

```bash
git clone https://github.com/laudisio/organization-app.git
cd organization-app
npm ci
npm run build --workspace=shared
```

3. Faça o build e deploy da infraestrutura com AWS SAM:

```bash
cd infra
sam build
sam deploy --guided
```

4. Responda às perguntas do `sam deploy --guided`:
   - **Stack Name**: `organization-app`
   - **AWS Region**: `us-east-1`
   - **Parameter AllowedEmail**: `rafalau2202@gmail.com`
   - **Parameter SesFromEmail**: `rafalau2202@gmail.com`
   - **Parameter AppBaseUrl**: `http://localhost:5173` *(atualizaremos para a URL do Amplify no Passo 5)*
   - **Confirm changes before deploy**: `y`
   - **Allow SAM CLI IAM role creation**: `y`
   - **Disable rollback**: `n`
   - **ApiFunction has no authentication...** *(se perguntar sobre `/health`)*: `y`
   - **Save arguments to configuration file**: `y`

5. Ao final, o CloudShell exibirá a tabela **Outputs**. **Anote esses 4 valores:**
   - `ApiUrl`
   - `CognitoUserPoolId`
   - `CognitoUserPoolClientId`
   - `AwsRegion`

---

## Passo 3 — Criar sua conta exclusiva no Amazon Cognito

Como o cadastro público está desativado (`AllowAdminCreateUserOnly: true`), crie sua conta executando no CloudShell (substitua `<CognitoUserPoolId>` pelo valor anotado no Passo 2):

```bash
cd ~/organization-app
./scripts/create-admin-user.sh <CognitoUserPoolId> rafalau2202@gmail.com us-east-1
```

Você receberá um e-mail com uma **senha temporária**. No primeiro login no aplicativo, a tela pedirá automaticamente para você escolher sua senha definitiva.

---

## Passo 4 — Publicar o frontend no AWS Amplify Hosting

1. No Console da AWS, pesquise por **AWS Amplify** e clique em **Create new app**.
2. Escolha **GitHub**, autorize e selecione o repositório **`laudisio/organization-app`** e a branch **`main`**.
3. O Amplify detectará automaticamente o arquivo `amplify.yml` do projeto.
4. Antes de concluir (ou em **Hosting → Environment variables** após criar), adicione estas 4 variáveis de ambiente usando os valores do Passo 2:

| Variável | Valor |
| --- | --- |
| `VITE_API_URL` | `<ApiUrl>` (sem barra no final) |
| `VITE_AWS_REGION` | `us-east-1` |
| `VITE_COGNITO_USER_POOL_ID` | `<CognitoUserPoolId>` |
| `VITE_COGNITO_CLIENT_ID` | `<CognitoUserPoolClientId>` |

5. Salve e aguarde o deploy finalizar. Anote a URL pública gerada pelo Amplify (ex.: `https://main.d1234abcd.amplifyapp.com`).
6. No menu esquerdo do app no Amplify, vá em **Hosting → Rewrites and redirects** → **Manage redirects** e adicione uma regra para rotas SPA (para links diretos de e-mail como `/tarefas` funcionarem):
   - **Source address**: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>`
   - **Target address**: `/index.html`
   - **Type**: `200 (Rewrite)`

---

## Passo 5 — Atualizar `AppBaseUrl` no backend (CORS e links dos e-mails)

No CloudShell, execute o comando abaixo trocando `https://SUA-URL.amplifyapp.com` pela URL do Passo 4:

```bash
cd ~/organization-app/infra
sam deploy --parameter-overrides \
  AllowedEmail=rafalau2202@gmail.com \
  SesFromEmail=rafalau2202@gmail.com \
  AppBaseUrl=https://SUA-URL.amplifyapp.com
```

Pronto! Agora:
- Os links dentro dos e-mails de lembrete e do relatório semanal apontam para sua URL real no Amplify.
- O CORS da API autoriza sua URL real no Amplify.
- Os lembretes e o relatório semanal de sexta-feira às 08h (Brasília) funcionam 24h por dia com o navegador fechado.

---

## Como alterar o e-mail autorizado no futuro

1. Verifique o novo e-mail no **Amazon SES** (Passo 1).
2. Atualize o stack no CloudShell com o novo `AllowedEmail` e `SesFromEmail`:
   ```bash
   cd ~/organization-app/infra
   sam deploy --parameter-overrides \
     AllowedEmail=novo@email.com \
     SesFromEmail=novo@email.com \
     AppBaseUrl=https://SUA-URL.amplifyapp.com
   ```
3. Crie o novo usuário no Cognito com `./scripts/create-admin-user.sh` e remova o usuário antigo no console do Cognito.

---

## Estimativa de custos mensais na AWS (uso pessoal de 1 usuário)

| Serviço AWS | Uso estimado (1 pessoa) | Custo esperado / mês |
| --- | --- | --- |
| **AWS Amplify Hosting** | Build de ~2 min + poucos MB de tráfego | **US$ 0,00** (Free Tier) / ~US$ 0,10 após |
| **Amazon Cognito** | 1 usuário ativo (Free Tier eterno: até 10.000 MAU) | **US$ 0,00** |
| **API Gateway (HTTP API)** | ~1.000–5.000 requisições/mês | **US$ 0,00** (Free Tier) / ~US$ 0,01 após |
| **AWS Lambda** | ~46.000 invocações/mês (API + checagens EventBridge; Free Tier eterno: 1.000.000 req/mês) | **US$ 0,00** |
| **Amazon EventBridge** | 2 regras agendadas | **US$ 0,00** |
| **Amazon DynamoDB (On-Demand)** | < 10 MB de dados + ~50.000 leituras pequenas/mês | **US$ 0,00 – US$ 0,10** |
| **Amazon SES** | ~30–100 e-mails/mês (US$ 0,10 a cada 1.000 e-mails) | **US$ 0,00 – US$ 0,01** |
| **Total estimado** | | **US$ 0,00 a US$ 0,25 / mês** |

> **Dica de segurança de custos:** no Console da AWS, em **Billing and Cost Management → Budgets**, crie um orçamento gratuito (*Zero spend* ou US$ 2/mês) com alerta por e-mail.
