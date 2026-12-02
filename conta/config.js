/* ============================================================
   CONTAS · edita aqui depois de criares o projeto no Supabase.
   Estes valores são PÚBLICOS (podem estar no site).
   NUNCA metas aqui a chave "service_role" nem o token do bot.
   ============================================================ */
window.TASCA_CONTA = {
  // Supabase > Project Settings > Data API > Project URL
  supabaseUrl: "COLA_AQUI_O_PROJECT_URL",          // ex: "https://abcdefgh.supabase.co"

  // Supabase > Project Settings > API Keys > "anon public" (ou "publishable")
  supabaseAnonKey: "COLA_AQUI_A_ANON_KEY",

  // OBRIGATÓRIO: nome do bot do Telegram do botão "Log in with Telegram", sem @.
  // O login é feito com o Telegram. Sem isto ninguém consegue entrar.
  telegramBot: "",                                  // ex: "TascaDosGreensBot"

  // Ligar/desligar o botão "Entrar" no topo das páginas v3 e v4.
  ativo: true
};
