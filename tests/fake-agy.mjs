// Giả lập `agy -p` cho kiểm thử, không gọi mạng.
const mode = process.env.FAKE_AGY;
const prompt = process.argv[process.argv.indexOf('-p') + 1];
const items = [...prompt.split('Văn bản cần dịch:')[1].matchAll(/^\[\[(\d+)\]\] (.*)$/gm)];
const out = (o) => console.log(JSON.stringify(o));
const reply = (list) => list.map((m) => `[[${m[1]}]] VI:${m[2]}`).join('\n\n');
if (mode === 'hang') setInterval(() => {}, 1000);
else if (mode === 'auth') { console.error('Error: authentication required'); process.exitCode = 1; }
else if (mode === 'quota') { out({ status: 'ERROR', response: '', error: 'Model quota reached' }); process.exitCode = 1; }
else if (mode === 'missing') out({ status: 'SUCCESS', response: reply(items.slice(1)) });
else if (mode === 'partial') out({ status: 'SUCCESS', response: reply(items), finished_reason: 'print_timeout' });
else out({ status: 'SUCCESS', response: reply(items) });
