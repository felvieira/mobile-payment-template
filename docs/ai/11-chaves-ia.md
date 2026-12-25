# Chaves de IA

Conferido na documentação oficial em 24/12/2026.

| Variável | Onde criar | Atenção |
|---|---|---|
| `OPENROUTER_API_KEY` | [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) | Defina o limite de crédito ao criar |
| `OPENAI_API_KEY` | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | Use um projeto por app |
| `GROQ_API_KEY` | [console.groq.com/keys](https://console.groq.com/keys) | |
| `FAL_KEY` | [fal.ai/dashboard/keys](https://fal.ai/dashboard/keys) | Escolha a permissão `API`. A chave aparece uma vez |
| `HIGGSFIELD_API_KEY` | [console.higgsfield.ai](https://console.higgsfield.ai) | Junte os dois valores: `id:segredo`. O saldo vence em um ano |
| `MAGNIFIC_API_KEY` | [magnific.com, API Keys](https://www.magnific.com/user/organization/api-keys) | Planos individuais permitem de 1 a 3 chaves |
| `ELEVENLABS_API_KEY` | [elevenlabs.io, API Keys](https://elevenlabs.io/app/developers/api-keys) | Limite escopo e créditos. Validade em **Never** |
| `AI_LOCAL_API_KEY` | Seu servidor | Opcional. O Ollama ignora |

O app usa só a API, sempre no servidor. Nunca crie uma variável `NEXT_PUBLIC_` ou `VITE_` com essas chaves: ela iria para o navegador.

## Conferir

```bash
npm run ai:keys
```

Consulta cada provedor sem gerar nada e sem mostrar valores. Avisa se a chave da OpenRouter está sem limite de gasto.

## Desenvolvimento: chaves comuns

Neste Mac, as chaves de desenvolvimento ficam em `~/.config/ia/dev.env`, com cópia no repositório privado `felvieira/ia-segredos`. Para usar em qualquer projeto:

```bash
set -a; . "$HOME/.config/ia/dev.env"; set +a
npm run dev
```

O `.env.local` só preenche o que ainda não está no ambiente, então as chaves comuns têm prioridade.

## Produção: uma chave por app

1. Crie a chave com o nome do app e um limite de gasto mensal.
2. Grave em `~/.config/<projeto>/prod.env` e no ambiente do Coolify.
3. Rode `npm run ai:keys` com esse arquivo.

Com uma chave por app, um vazamento ou excesso de uso não derruba os outros, e o painel do provedor separa o gasto.

## Nomes antigos

| Nome em outros projetos | Nome padrão |
|---|---|
| `FAL_AI_API_KEY`, `FAL_API_KEY` | `FAL_KEY` |
| `OPENROUTER_KEY` | `OPENROUTER_API_KEY` |
| `OPENAI_KEY` | `OPENAI_API_KEY` |
| `HF_CREDENTIALS` | `HIGGSFIELD_API_KEY` |

`npm run secrets -- import-env` já faz essa troca.
