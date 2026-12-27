const TEXT_MODEL = "@cf/zai-org/glm-4.7-flash";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const CHANNEL = "@ArchCanvasAI";
const TIME_ZONE = "Asia/Tehran";

const CATEGORY_INFO = {
  interior: {
    label: "Interior Design",
    hashtags: "#InteriorDesign #InteriorArchitecture #ArchCanvasAI",
    direction: "Create a distinctive, realistic interior-design visualization. Focus on a single coherent room or connected interior space: living room, kitchen, bedroom, workspace, hospitality interior, gallery, or thoughtfully designed small space. Specify a clear design concept, functional layout, believable human scale, furniture placement, architectural details, materials, textures, lighting design, natural light, and a carefully composed editorial camera view. Use plausible construction and ergonomics; avoid impossible room geometry, floating furniture, inconsistent windows, clutter, and distorted perspective. Aim for refined professional interior photography or high-end architectural visualization. Do not include people or text unless essential (prefer no people).",
  },
  architecture: {
    label: "Architecture",
    hashtags: "#Architecture #ArchitecturalDesign #ArchCanvasAI",
    direction: "Create an original, credible architectural visualization of a building or built environment. Explore a distinctive house, cultural building, pavilion, library, museum, small public building, contemporary residence, or sustainable urban project. Describe massing, proportions, facade rhythm, structure, roofline, openings, material palette, site and landscape context, climate-responsive features, daylight, and a compelling professional camera composition. Keep the design physically plausible, structurally coherent, buildable, and consistent in scale; avoid impossible cantilevers, contradictory geometry, random windows, and fantasy structures unless explicitly requested as conceptual architecture. Aim for sophisticated professional architectural photography or photorealistic visualization. Do not include people or text unless essential (prefer no people).",
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function getLocalParts(timestamp) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { hour: Number(values.hour), minute: Number(values.minute) };
}

function categoryForTimestamp(timestamp) {
  const { hour } = getLocalParts(timestamp);
  return hour % 2 === 0 ? "interior" : "architecture";
}

function parseIdea(raw) {
  const text = String(raw || "").trim();
  const titleMatch = text.match(/TITLE:\s*(.+)/i);
  const promptMatch = text.match(/PROMPT:\s*([\s\S]+)/i);
  const title = (titleMatch?.[1]?.trim() || "A Space in Focus")
    .replace(/^["']|["']$/g, "")
    .slice(0, 80);
  const prompt = (promptMatch?.[1]?.trim() || text)
    .replace(/^["']|["']$/g, "")
    .slice(0, 700);

  if (!prompt || prompt.length < 40) {
    throw new Error("The prompt model returned an empty or too-short image prompt.");
  }
  return { title, prompt };
}

async function createIdea(env, category) {
  const info = CATEGORY_INFO[category];
  const result = await env.AI.run(TEXT_MODEL, {
    messages: [
      {
        role: "system",
        content:
          "You are a senior architect, interior designer, and architectural visualization art director. Create original, visually sophisticated, technically plausible, safe-for-work design imagery for a public architecture channel. Follow the requested category closely. Never imitate a named living designer's signature style. Avoid logos, trademarks, copyrighted buildings as exact replicas, identifiable real people's likenesses, political messaging, sexual content, graphic violence, watermarks, signatures, and text rendered inside images. Prioritize strong design ideas, believable proportions, material realism, coherent geometry, and excellent visual composition.",
      },
      {
        role: "user",
        content:
          `Category: ${info.label}.\nDesign direction: ${info.direction}\n\nInvent one fresh, specific concept. Return exactly this format and nothing else:\nTITLE: a concise evocative title\nPROMPT: one detailed image-generation prompt of roughly 75-110 words. Describe subject, composition, spatial or architectural details, materials, lighting, atmosphere, and visual style. Do not request text, lettering, watermarks, signatures, or logos in the image.`,
      },
    ],
    max_tokens: 420,
    temperature: 0.9,
    chat_template_kwargs: { enable_thinking: false },
  });

  const message = result?.choices?.[0]?.message;
  const content = message?.content;
  const raw =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((part) => part?.text ?? "").join("\n")
        : typeof result?.response === "string"
          ? result.response
          : "";

  if (!raw.trim()) {
    const finishReason = result?.choices?.[0]?.finish_reason ?? "unknown";
    throw new Error(`Text model returned no visible content (finish_reason=${finishReason}).`);
  }
  return parseIdea(raw);
}

async function makeImage(env, prompt) {
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", "1024");
  form.append("height", "1024");
  const formResponse = new Response(form);
  const result = await env.AI.run(IMAGE_MODEL, {
    multipart: {
      body: formResponse.body,
      contentType: formResponse.headers.get("content-type"),
    },
  });

  if (!result?.image || typeof result.image !== "string") {
    throw new Error("The image model did not return a base64 image.");
  }
  const binary = atob(result.image);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: "image/jpeg" });
}

async function publishOne(env, category) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    return { skipped: true, reason: "TELEGRAM_BOT_TOKEN is not configured." };
  }

  const info = CATEGORY_INFO[category];
  const { title, prompt } = await createIdea(env, category);
  const photo = await makeImage(env, prompt);
  const caption = [
    title,
    "",
    info.label,
    "",
    "Prompt:",
    prompt,
    "",
    "🏛️ AI-generated design concept",
    info.hashtags,
  ].join("\n").slice(0, 1000);

  const body = new FormData();
  body.append("chat_id", CHANNEL);
  body.append("caption", caption);
  body.append("photo", photo, "archcanvas-ai.jpg");

  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`,
    { method: "POST", body },
  );
  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(`Telegram rejected the post: ${result.description || response.status}`);
  }
  return {
    ok: true,
    channel: CHANNEL,
    category: info.label,
    title,
    messageId: result.result?.message_id ?? null,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        service: "ArchCanvas AI",
        status: "online",
        channel: CHANNEL,
        timezone: TIME_ZONE,
        postingSchedule: "Every hour at minute 00 Tehran time",
        categoryRotation: "Even hours: interior design; odd hours: architecture",
        textModel: TEXT_MODEL,
        imageModel: IMAGE_MODEL,
        telegramTokenConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
        adminSecretConfigured: Boolean(env.ADMIN_SECRET),
      });
    }

    if (request.method === "POST" && url.pathname === "/run") {
      if (!env.ADMIN_SECRET) {
        return json({ ok: false, error: "ADMIN_SECRET is not configured." }, 503);
      }
      if (request.headers.get("authorization") !== `Bearer ${env.ADMIN_SECRET}`) {
        return json({ ok: false, error: "Unauthorized." }, 401);
      }
      try {
        const requested = url.searchParams.get("category");
        const category =
          requested === "interior" || requested === "architecture"
            ? requested
            : categoryForTimestamp(Date.now());
        const result = await publishOne(env, category);
        return json(result, result.skipped ? 503 : 200);
      } catch (error) {
        console.error("Manual publishing failed:", error);
        return json({ ok: false, error: String(error?.message || error) }, 502);
      }
    }

    return json({ error: "Not found." }, 404);
  },

  async scheduled(controller, env, ctx) {
    const local = getLocalParts(controller.scheduledTime);
    if (local.minute !== 0) return;
    const category = categoryForTimestamp(controller.scheduledTime);
    ctx.waitUntil(
      publishOne(env, category).catch((error) => {
        console.error("Scheduled publishing failed:", error);
      }),
    );
  },
};
