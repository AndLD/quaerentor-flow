/**
 * A page's raw answer as its contents, in one order, for two answers to be compared. The payload of the React server components is cut into scripts
 * and its rows are numbered as each is ready, so two answers of the same contents may differ in the cuts, the numbers and the order; nothing else is
 * taken out: what a row says stays, word for word.
 */
export const contentOf = (body: string): string =>
  body
    .replaceAll(/"\]\)<\/script><script(?: [^>]*)?>self\.__next_f\.push\(\[1,"/g, '')
    // The first row begins its script, so it gets a line of its own as the others have
    .replaceAll('self.__next_f.push([1,"', '$&\n')
    .replaceAll('\\n', '\n')
    .split('\n')
    .map((line) => line.replace(/^[0-9a-f]+:/, '#:').replaceAll(/\$(L?)[0-9a-f]+(?=[\\":])/g, '$$$1#'))
    .sort()
    .join('\n')
