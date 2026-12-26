export function GET() {
  return Response.json({ status: 'ok' });
}

export function POST() {
  return Response.json({
    version: '1.0',
    response: {
      text: 'Миша, связь с сервером работает!',
      end_session: false
    }
  });
}
