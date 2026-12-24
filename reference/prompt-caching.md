# Prompt caching (Claude API)

Read this when building or debugging an agent loop that calls the Claude API directly, or when the bill looks wrong. Verified against the Anthropic docs on 2026-12-23. Prices and minimums change with each model release, so check [the caching page](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) before budgeting against a number.

## Cost

| | Multiplier on base input price |
|---|---|
| 5-minute cache write | 1.25x |
| 1-hour cache write | 2x |
| Cache read, Fable 5.1 / 5.2 | 0.025x |
| Cache read, Opus 5.5 / 5.6 and Sonnet 5.5 / 5.6 | 0.05x |
| Cache read, all other models (including Haiku 5.5) | 0.1x |

These stack with the 50% Message Batches discount. What batches don't guarantee is the hit: jobs run concurrently and in any order, so hit rates range from about 30% to 98%. Budget a batch job at the batch price and treat cache savings as upside.

## Minimum cacheable prompt

| Tokens | Models |
|---|---|
| 512 | Fable 5 and later, Opus 5 and later, Sonnet 5.5 / 5.6, Haiku 5.5 |
| 1,024 | Opus 4.8, Sonnet 5, Sonnet 4.6 |
| 2,048 | Opus 4.7 |
| 4,096 | Opus 4.6, Opus 4.5, Haiku 4.5 |

A shorter prompt is processed uncached with no error.

## Placement

- **Order: `tools` → `system` → `messages`.** A change at one level invalidates that level and everything after it. Static content first, varying content last.
- **Put the breakpoint on the last block that stays identical, not the last block.** Writes happen only at breakpoints. A breakpoint on a timestamp or on the incoming message writes a new entry every request and never reads one.
- **Automatic caching** (top-level `cache_control`) suits a plain growing chat. When the tail varies, use explicit block-level breakpoints.
- **Up to 4 breakpoints, free to add.** Usual agent layout: end of tools, end of static system prompt, end of retrieved context, last message.
- **The lookback is 20 blocks.** If a turn can push the breakpoint 20 or more blocks past the last write, add a second breakpoint further back from the start. A run of consecutive `tool_use` blocks counts as one position, and so does a run of `tool_result` blocks.
- **TTL:** the 5-minute cache refreshes free on every hit, which suits tight loops. Use `ttl: "1h"` when gaps run longer, such as slow human replies or long side agents. With mixed TTLs, the 1-hour breakpoints come first.
- **Pre-warm** a latency-sensitive entry point with `max_tokens: 0` and the breakpoint on the shared prefix, using the same thinking and effort settings as real traffic. Not allowed inside a batch.
- **Tool search:** a tool with `defer_loading: true` can't carry `cache_control`. Put the breakpoint on a tool that loads up front.

## What breaks it

| Change | Invalidates |
|---|---|
| Any tool definition | Everything |
| Web search toggle, citations toggle, fast/standard speed | System and messages |
| `tool_choice`, adding or removing images | Messages |
| Thinking config, `output_config.effort` | Messages always; tools and system too on some models |

Keep all of these fixed for the length of a run.

## Measure it

Total input = `input_tokens` + `cache_read_input_tokens` + `cache_creation_input_tokens`; `input_tokens` alone is only the part after the last breakpoint. If both cache fields are 0, nothing was cached, usually because the prompt is under the minimum. Log the hit rate per run. A sudden drop means something upstream started varying.
