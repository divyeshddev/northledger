const MAILPIT = process.env.NL_MAILPIT_URL || 'http://127.0.0.1:54424';

/** Waits for the newest mail to `to` and returns the first Supabase verify link in it. */
export async function mailLink(to: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = (await (await fetch(`${MAILPIT}/api/v1/messages`)).json()) as {
      messages: { ID: string; To: { Address: string }[] }[];
    };
    const m = list.messages.find((x) => x.To.some((t) => t.Address === to));
    if (m) {
      const full = (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as {
        HTML: string;
      };
      const href = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec(full.HTML)?.[1];
      if (href) return href.replaceAll('&amp;', '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email for ${to}`);
}
