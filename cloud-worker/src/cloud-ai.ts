export interface CloudAIConfig {
  provider: 'gemini' | 'openai';
  apiKeys: string[]; // supports multiple keys for rotation
  model: string;
  baseUrl?: string;
}

function splitTextIntoChunks(text: string, maxChars = 4500): string[] {
  if (text.length <= maxChars) return [text];
  const paragraphs = text.split(/\n+/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length > maxChars && current.length > 0) {
      chunks.push(current.trim());
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function callGeminiOnce(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.4
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!out.trim()) {
    throw new Error('Gemini API returned empty content');
  }
  return out.trim();
}

async function callOpenAIOnce(
  apiKey: string,
  baseUrl: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI-compatible API ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const out = data.choices?.[0]?.message?.content || '';
  if (!out.trim()) {
    throw new Error('OpenAI-compatible API returned empty content');
  }
  return out.trim();
}

async function callWithKeyRotation(
  config: CloudAIConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const keys = config.apiKeys.map((k) => k.trim()).filter(Boolean);
  if (keys.length === 0) {
    throw new Error('Thiếu API key cho chế độ dịch Cloud AI.');
  }

  let lastError: Error | null = null;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    try {
      if (config.provider === 'gemini') {
        return await callGeminiOnce(key, config.model || 'gemini-2.5-flash', systemPrompt, userPrompt);
      } else {
        return await callOpenAIOnce(
          key,
          config.baseUrl || 'https://openrouter.ai/api/v1',
          config.model || 'google/gemini-2.0-flash-exp:free',
          systemPrompt,
          userPrompt
        );
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // Rotate to next key on rate limit or auth error
    }
  }
  throw lastError || new Error('Không thể gọi AI API');
}

export async function translateChapterCloud(params: {
  config: CloudAIConfig;
  systemPrompt: string;
  originalTitle: string;
  sourceText: string;
  novelTitle: string;
  sourceLang: string;
  targetLang: string;
}): Promise<{ translatedTitle: string; translatedText: string }> {
  const chunks = splitTextIntoChunks(params.sourceText, 4500);
  let translatedTitle = params.originalTitle;
  const translatedParts: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const isFirst = i === 0;
    const chunkPrompt = isFirst
      ? `Truyện: ${params.novelTitle}
Ngôn ngữ: ${params.sourceLang} -> ${params.targetLang}
Tiêu đề gốc: ${params.originalTitle}

--- NỘI DUNG GỐC (Phần 1/${chunks.length}) ---
${chunks[i]}`
      : `Tiếp tục dịch phần ${i + 1}/${chunks.length} của chương "${translatedTitle}". Không cần viết lại dòng TITLE, chỉ trả về nội dung dịch liền mạch:

${chunks[i]}`;

    const raw = await callWithKeyRotation(params.config, params.systemPrompt, chunkPrompt);

    if (isFirst) {
      const lines = raw.split(/\r?\n/);
      if (/^TITLE\s*:/i.test(lines[0]?.trim() || '')) {
        translatedTitle = lines[0].replace(/^TITLE\s*:/i, '').trim() || params.originalTitle;
        translatedParts.push(lines.slice(1).join('\n').trim());
      } else {
        translatedParts.push(raw.trim());
      }
    } else {
      translatedParts.push(raw.replace(/^TITLE\s*:.*\r?\n/i, '').trim());
    }
  }

  return {
    translatedTitle,
    translatedText: translatedParts.join('\n\n')
  };
}
