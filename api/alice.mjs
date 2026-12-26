import { timingSafeEqual } from 'node:crypto';
const reply = (text, end = false, state) => Response.json({
  version: '1.0', response: { text, end_session: end },
  ...(state ? { session_state: state } : {})
});
export function GET() { return Response.json({status:'ok'}); }
export async function POST(request) {
  const a = Buffer.from(new URL(request.url).searchParams.get('token') || '');
  const b = Buffer.from(process.env.ALICE_WEBHOOK_SECRET || '');
  if (!b.length || a.length !== b.length || !timingSafeEqual(a,b)) {
    return Response.json({error:'Forbidden'}, {status:403});
  }
  let data;
  try { data = await request.json(); } catch { return reply('Не удалось прочитать запрос.'); }
  const question = String(data?.request?.command || '').trim().slice(0,1000);
  if (!question) return reply('Привет, Миша! Я готов. Что хочешь спросить?',false,{});
  if (/^(стоп|выход|выйти|до свидания|закончить)$/i.test(question)) return reply('До встречи, Миша!',true,{});
  const key = process.env.OPENAI_API_KEY;
  if (!key) return reply('Ключ OpenAI пока не настроен.');
  const old = data?.state?.session || {};
  const input = [];
  if (!data?.session?.new && typeof old.q === 'string' && typeof old.a === 'string') {
    input.push({role:'user',content:old.q.slice(0,200)},{role:'assistant',content:old.a.slice(0,200)});
  }
  input.push({role:'user',content:question});
  try {
    const res = await fetch('https://api.openai.com/v1/responses',{
      method:'POST',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({
        model:'gpt-6-luna', reasoning:{effort:'none'},
        instructions:'Ты личный голосовой помощник Михаила. Отвечай по-русски, ясно и кратко, обычно одним или двумя предложениями без Markdown. Если нужны актуальные данные, честно скажи, что у тебя нет поиска в интернете. Не утверждай, что выполнил внешние действия.',
        input, max_output_tokens:150, store:false
      }), signal:AbortSignal.timeout(3300)
    });
    if (!res.ok) {
      console.error('OpenAI HTTP',res.status);
      if (res.status===429) return reply('Достигнут лимит или закончился баланс OpenAI. Проверь настройки.');
      if ([401,403].includes(res.status)) return reply('Проверь ключ OpenAI и его разрешения.');
      return reply('OpenAI вернул ошибку. Попробуй ещё раз.');
    }
    const result = await res.json();
    const text = (result.output || []).flatMap(x=>x.content || []).filter(x=>x.type==='output_text'||x.type==='refusal').map(x=>x.text||x.refusal||'').join(' ').trim();
    if (!text) return reply('Нет ответа. Попробуй ещё раз.');
    const answer=text.replace(/[*#]/g,'').slice(0,900);
    const state={q:question.slice(0,200),a:answer.slice(0,200)};
    while (Buffer.byteLength(JSON.stringify(state),'utf8')>950) {
      state.q=state.q.slice(0,-10); state.a=state.a.slice(0,-10);
    }
    return reply(answer,false,state);
  } catch (err) {
    console.error('OpenAI request failed',err?.name);
    return reply('Ответ занял слишком много времени. Попробуй задать вопрос короче.');
  }
}
