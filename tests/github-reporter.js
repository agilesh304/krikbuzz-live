// Turns each failed test into a GitHub annotation.
export default async function* annotate(events) {
  for await (const { type, data } of events) {
    if (type !== 'test:fail') continue;
    const { message, cause } = data.details.error;
    const text = String(cause?.stack ?? message).slice(0, 900).replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A');
    yield `::error title=${data.name.replaceAll(/[:,]/g, ' ')}::${text}\n`;
  }
}
