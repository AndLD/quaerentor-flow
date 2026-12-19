/** The web server answers. */
export function GET(): Response {
  return Response.json({ status: 'ok' })
}
