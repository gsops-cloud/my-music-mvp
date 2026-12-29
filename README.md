# My Music

Player privado para ouvir no navegador as músicas guardadas no Azure Blob Storage, com login pelo Supabase.

- **Site e API:** Next.js, publicado na Vercel
- **Login:** Supabase Auth
- **Músicas:** contêiner privado no Azure Blob Storage

## Variáveis de ambiente

| Variável | Valor |
|---|---|
| `AZURE_STORAGE_CONNECTION_STRING` | Portal do Azure: **Segurança + rede > Chaves de acesso > Cadeia de conexão** |
| `AZURE_CONTAINER` | Nome do contêiner (`musicas`) |
| `SUPABASE_URL` | URL do projeto, em **Connect** no painel do Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Chave publicável (`sb_publishable_...`), no mesmo lugar |
| `ALLOWED_EMAILS` | E-mails que podem entrar, separados por vírgula |

A cadeia de conexão dá controle total da conta de armazenamento. Nunca a envie ao Git nem use o prefixo `NEXT_PUBLIC_` nela.

## Configurar o Supabase
1. Crie um projeto em https://supabase.com/dashboard.
2. Em **Authentication > Users > Add user**, crie seu usuário com e-mail e senha, já confirmado.
3. Em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up**.

## Rodar neste computador
Copie `.env.example` para `.env`, preencha e rode:
```bash
docker compose up --build -d
```
Acesse http://localhost:3000. Depois de alterar o `.env`, rode `docker compose up -d` novamente.

## Publicar na Vercel
1. Envie o projeto para um repositório **privado** no GitHub.
2. Em https://vercel.com/new, importe o repositório.
3. Deixe **Root Directory** vazio.
4. Em **Environment Variables**, cadastre as cinco variáveis da tabela.
5. Clique em **Deploy**.

Ao mudar uma variável na Vercel, faça um novo deploy para ela valer.

## Como funciona
- As pastas do player são as pastas do contêiner. Para criar uma, envie as músicas dentro dela (ex.: `forro/musica.mp3`).
- Ao tocar, o servidor gera um link temporário (6 horas), só de leitura e válido para aquela música. O navegador toca direto do Azure.
- No fim de uma pasta, o player continua na próxima; depois da última, volta à primeira.
- No celular, a tela de bloqueio mostra o nome da música e os botões Anterior e Próxima.
- O sistema não altera nem apaga arquivos no Azure.
- Alguns formatos, como WMA, não tocam nos navegadores.
- A mesa de som tem volume, ganho, graves, médios, agudos, balanço e luzes de nível (L+R). Os ajustes ficam salvos no navegador.

## Liberar a mesa de som (CORS)
Sem isso, só o volume funciona. No portal do Azure, abra a conta de armazenamento, vá em **Configurações > Compartilhamento de recursos (CORS) > Serviço Blob** e adicione:

| Campo | Valor |
|---|---|
| Origens permitidas | `https://my-music-mvp.vercel.app,http://localhost:3000` |
| Métodos permitidos | `GET` |
| Cabeçalhos permitidos | `*` |
| Cabeçalhos expostos | `Content-Range,Content-Length,Accept-Ranges` |
| Idade máxima | `3600` |
