# image-gen Skill

Generate and describe images using OpenAI DALL-E and AI vision models.

## Required Environment Variables

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | Yes (for generation) | OpenAI API key for DALL-E 2 / DALL-E 3 and GPT-4o-mini vision |
| `ANTHROPIC_API_KEY` | No | Anthropic API key; preferred for `describe_image` when present |

## Available Actions

### `generate_image`

Generate an image from a text prompt using DALL-E.

**Parameters**

| Name | Type | Required | Default | Description |
|---|---|---|---|---|
| `prompt` | string | Yes | — | Text description of the image to generate |
| `model` | string | No | `dall-e-3` | Model to use (`dall-e-3`, `dall-e-2`) |
| `size` | string | No | `1024x1024` | `256x256`, `512x512`, `1024x1024`, `1792x1024`, `1024x1792` |
| `quality` | string | No | `standard` | `standard` or `hd` |
| `style` | string | No | `vivid` | `vivid` or `natural` |
| `savePath` | string | No | — | Local file path to save the generated image |

**Returns** `{ url, revisedPrompt, savedTo, model, size }`

**Example**

```json
{
  "action": "generate_image",
  "params": {
    "prompt": "A photorealistic red fox sitting in a snowy forest at dusk",
    "quality": "hd",
    "style": "natural",
    "savePath": "/tmp/fox.png"
  }
}
```

---

### `generate_variations`

Generate variations of an existing image using DALL-E 2.

**Parameters**

| Name | Type | Required | Default | Description |
|---|---|---|---|---|
| `imagePath` | string | Yes | — | Local path to the source PNG image |
| `count` | number | No | `1` | Number of variations (1–4) |
| `size` | string | No | `1024x1024` | Output size |

**Returns** `{ variations: [{ url }], count }`

**Example**

```json
{
  "action": "generate_variations",
  "params": {
    "imagePath": "/tmp/fox.png",
    "count": 2
  }
}
```

---

### `describe_image`

Generate a text description of a local image using AI vision. Uses `claude-haiku-4-5` when `ANTHROPIC_API_KEY` is set, otherwise falls back to `gpt-4o-mini`.

**Parameters**

| Name | Type | Required | Default | Description |
|---|---|---|---|---|
| `imagePath` | string | Yes | — | Local path to the image file |
| `question` | string | No | `Describe this image in detail.` | Specific question to ask about the image |

**Returns** `{ description, model }`

**Example**

```json
{
  "action": "describe_image",
  "params": {
    "imagePath": "/tmp/fox.png",
    "question": "What colors and mood does this image convey?"
  }
}
```

## Notes

- `generate_variations` requires a square PNG image and uses DALL-E 2 (DALL-E 3 does not support variations).
- `hd` quality and non-square sizes (`1792x1024`, `1024x1792`) are only available for DALL-E 3.
- DALL-E 3 may revise your prompt; the revised version is returned as `revisedPrompt`.
- Supported image formats for `describe_image`: `png`, `jpg`/`jpeg`, `gif`, `webp`.
