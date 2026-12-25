# Login

Auth.js v5 com sessão em JWT. O ID da sessão é o `User.id` do banco, criado no primeiro login e localizado pelo e-mail. Use `getSessionUser()` no servidor.

| Onde | Fluxo |
|---|---|
| Navegador | OAuth do Google por redirecionamento |
| Android e iOS | `tauri-plugin-google-auth` devolve um ID token, validado pelo provedor `google-native` |

O Google bloqueia o OAuth dentro de WebView, por isso o app usa o fluxo nativo.

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: cliente Web.
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: o mesmo cliente Web. O Android emite o token para ele.
- Cliente Android: crie com o pacote e o SHA-1 da chave. Na Play, use o SHA-1 da assinatura do app, além do SHA-1 da chave de upload. Não entra em variável.
- `NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID`: cliente iOS.

As variáveis `NEXT_PUBLIC_*` precisam existir no build do Next. Admins são os e-mails de `ADMIN_EMAILS`.
