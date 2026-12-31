# My Music

Player privado para ouvir no navegador as músicas guardadas no Azure Blob Storage, com login pelo Supabase. Cada pessoa tem o próprio acesso e as próprias playlists.

- **Site e API:** Next.js, publicado na Vercel
- **Login:** Supabase Auth
- **Playlists:** banco de dados do Supabase
- **Músicas:** contêiner privado no Azure Blob Storage

## Variáveis de ambiente

| Variável | Valor |
|---|---|
| `AZURE_STORAGE_CONNECTION_STRING` | Portal do Azure: **Segurança + rede > Chaves de acesso > Cadeia de conexão** |
| `AZURE_CONTAINER` | Nome do contêiner (`musicas`) |
| `SUPABASE_URL` | URL do projeto, em **Connect** no painel do Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Chave publicável (`sb_publishable_...`), no mesmo lugar |

A cadeia de conexão dá controle total da conta de armazenamento. Nunca a envie ao Git nem use o prefixo `NEXT_PUBLIC_` nela.

## Configurar o Supabase
1. Crie um projeto em https://supabase.com/dashboard.
2. Em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up**. Todo usuário do Supabase pode entrar no site, então só você deve criar contas.
3. Em **SQL Editor > New query**, cole o conteúdo de [supabase/playlists.sql](supabase/playlists.sql) e clique em **Run**. Isso cria as tabelas das playlists.

### Cadastrar uma pessoa
Em **Authentication > Users > Add user**, informe e-mail e senha e deixe o usuário já confirmado. Ela pode entrar na hora, sem mudar variáveis nem publicar de novo.

Para tirar o acesso, exclua o usuário na mesma tela. As playlists dele são apagadas junto, e uma sessão aberta pode durar até o token expirar (1 hora, no padrão do Supabase).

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
4. Em **Environment Variables**, cadastre as quatro variáveis da tabela.
5. Clique em **Deploy**.

Ao mudar uma variável na Vercel, faça um novo deploy para ela valer.

## Como funciona
- As pastas do player são as pastas do contêiner. Para criar uma, envie as músicas dentro dela (ex.: `forro/musica.mp3`).
- Ao tocar, o servidor gera um link temporário (6 horas), só de leitura e válido para aquela música. O navegador toca direto do Azure.
- No fim de uma pasta, o player continua na próxima; depois da última, volta à primeira. Com **Repetir pasta** ligado, ele fica na mesma pasta e recomeça.
- **Aleatório** embaralha a pasta ou playlist e só repete uma música depois de tocar todas. As duas escolhas ficam salvas no navegador.
- Várias pessoas podem usar ao mesmo tempo. Todas veem a mesma biblioteca, mas cada uma só vê as próprias playlists.
- Para montar uma playlist, dê um nome a ela na tela inicial, abra as pastas e toque nas músicas que quer incluir. Durante uma música, o botão **+ Playlist** do player envia a que está tocando para uma playlist existente ou nova. Ao tocar, ela recomeça quando chega ao fim.
- Se uma música for renomeada, movida ou apagada no Azure, ela deixa de aparecer nas playlists.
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
