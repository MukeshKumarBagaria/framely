// Template JSON contract — PRD §6 "Template Document Specification (JSON schema v1)".
// This is a ❄ CONTRACT per the PRD: geometry is pixels at print resolution in trim
// space (origin top-left of trim area). Bleed extends outward; only layers with
// `bleed: true` may draw past the trim edges.
import { z } from "zod";

const hexColor = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "must be a hex color");

// Same, but the 4-/8-digit alpha forms are allowed too. Only used where a
// colour must be able to fade to nothing (gradient stops) — the plain-colour
// fields stay strict so an `<input type="color">` can always round-trip them.
const hexColorAlpha = z
  .string()
  .regex(/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "must be a hex color, optionally with alpha");

const layerId = z.string().regex(/^[a-z0-9-]{1,32}$/);

const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{0,23}$/);

const layerCommon = z.object({
  id: layerId,
  // Human-readable name for this layer. Purely presentational: the customizer
  // uses it to label per-layer controls (e.g. the accent-colour pickers)
  // instead of showing a raw layer id.
  label: z.string().max(40).optional(),
  x: z.number(),
  y: z.number(),
  rotation: z.number().min(-180).max(180).default(0),
  opacity: z.number().min(0).max(1).default(1),
  locked: z.boolean().default(false),
  visible: z.boolean().default(true),
  bleed: z.boolean().default(false),
});

const imageSrc = z.string().refine(
  (v) => v.startsWith("asset://") || v.startsWith("https://") || v.startsWith("/"),
  "src must be asset://{uuid}, an https platform-CDN url, or a local /public path (dev only)"
);

export const imageLayerSchema = layerCommon.extend({
  type: z.literal("image"),
  src: imageSrc,
  role: z.enum(["background", "overlay", "sticker"]),
  w: z.number().positive(),
  h: z.number().positive(),
  fit: z.enum(["cover", "contain"]).default("cover"),
  // Mirror the artwork in place — lets one corner spray/decoration be reused in
  // all four corners without shipping four files.
  flipX: z.boolean().default(false),
  flipY: z.boolean().default(false),
});

export const photoSlotLayerSchema = layerCommon.extend({
  type: z.literal("photoSlot"),
  w: z.number().min(200),
  h: z.number().min(200),
  // "hexagon" is a flat-top hexagon inscribed in [w × h] — the honeycomb
  // collage shape. Its natural proportion is w : h = 2 : √3; give the slot that
  // ratio or the hexagon comes out stretched.
  // "scallop" is an ellipse inscribed in [w × h] whose edge is a ring of
  // rounded bumps — the wavy "cloud" frame of a baby-photo keepsake.
  shape: z.enum(["rect", "rounded", "circle", "heart", "hexagon", "scallop"]).default("rect"),
  cornerRadius: z.number().min(0).optional(),
  fit: z.literal("cover").default("cover"),
  focal: z.enum(["faces", "center"]).default("faces"),
  // How the photo sits inside the frame (PRD §7.1 crop model). Baseline is a
  // cover-fit; `scale` ≥ 1 zooms in on that, and offsetX/offsetY ∈ [-1,1] pan
  // the visible window within the leftover range (0 = centred). Resolution
  // independent, so the on-screen crop reproduces exactly in the print render.
  crop: z
    .object({
      scale: z.number().min(1).max(5).default(1),
      offsetX: z.number().min(-1).max(1).default(0),
      offsetY: z.number().min(-1).max(1).default(0),
    })
    .optional(),
  border: z
    .object({
      width: z.number().min(0).max(120),
      color: hexColor,
    })
    .optional(),
  // A frosted strip of the photo: within the horizontal band [y, y + h]
  // (slot-local px) the photo is redrawn blurred, so text set over it stands
  // out from a busy background. `feather` fades the band's edges into the
  // sharp photo (an edge flush with the slot doesn't fade); `dim` darkens the
  // blurred part for extra contrast.
  blurBand: z
    .object({
      y: z.number().min(0),
      h: z.number().positive(),
      radius: z.number().min(0).max(300),
      feather: z.number().min(0).default(0),
      dim: z.number().min(0).max(1).default(0),
    })
    .optional(),
  // Sticker-style hero photo: the subject is cut out of its background (the
  // workspace removes it in the browser) and drawn with a solid outline that
  // hugs the silhouette instead of a rectangular frame. The slot box only
  // bounds the cover-fit — its transparent parts show whatever lies beneath.
  cutout: z
    .object({
      outlineWidth: z.number().min(0).max(200).default(20),
      outlineColor: hexColor.default("#FFFFFF"),
      // Share of the slot height over which the lower edge fades out, so a body
      // cropped by the photo's bottom dissolves instead of ending in a hard line.
      fadeBottom: z.number().min(0).max(0.5).default(0),
      // Silhouette artwork (drawn into the slot box) shown while the slot has
      // no photo, so the empty template already reads as the finished design.
      placeholder: imageSrc.optional(),
    })
    .optional(),
});

export const textLayerSchema = layerCommon
  .extend({
    type: z.literal("text"),
    binds: fieldKey.optional(),
    text: z.string().optional(),
    // A block of optional details ("Age: 1 Year", "Blood Group: O+"…), one
    // line per field. Lines whose field is empty are left out and the rest
    // close up, so a customer shows only the details they fill in.
    lines: z
      .array(
        z.object({
          binds: fieldKey,
          prefix: z.string().max(40).default(""),
          suffix: z.string().max(40).default(""),
        })
      )
      .min(1)
      .max(12)
      .optional(),
    // Fixed text set around a bound field's value (e.g. "❤️" either side of a
    // name), so the customer only types the name and the decoration stays.
    // Left out along with the value when the field is empty.
    prefix: z.string().max(16).default(""),
    suffix: z.string().max(16).default(""),
    // One-line layers only: draw the prefix/suffix at this multiple of the
    // text size, since emoji rarely come out the size a design wants them.
    affixScale: z.number().min(0.5).max(3).default(1),
    font: z.string(),
    weight: z.number().min(100).max(900).default(400),
    sizePx: z.number().min(24).max(600),
    color: hexColor,
    align: z.enum(["left", "center", "right"]).default("left"),
    w: z.number().positive(),
    // Raised from the PRD §6.5 cap of 6 — a long message/letter block (e.g. a
    // birthday note) is a legitimate text layer and needs more wrap lines.
    maxLines: z.number().min(1).max(24).default(1),
    // Up to 3 for airy, widely spaced message blocks (e.g. a short note set
    // in a small comic hand with a line every ~2× its size).
    lineHeight: z.number().min(0.8).max(3).default(1.2),
    // Negative down to -30 so large display words can be set as tightly as a
    // designer's tracked-in lettering.
    letterSpacing: z.number().min(-30).max(50).default(0),
    autoFit: z.boolean().default(false),
    // Vertical stretch of the whole block (glyphs and line pitch alike), for
    // lettering a designer pulled taller than the font's own proportions.
    stretchY: z.number().min(0.5).max(2).default(1),
    italic: z.boolean().default(false),
    // Soft halo behind the glyphs (a canvas shadow with no offset) — the
    // glowing-headline look on dark designs. `blur` is in px at this doc's
    // resolution, so it scales along with the text.
    glow: z
      .object({
        color: hexColor,
        blur: z.number().min(0).max(300),
        opacity: z.number().min(0).max(1).default(1),
      })
      .optional(),
  })
  .refine((l) => [l.binds, l.text, l.lines].filter((v) => v !== undefined && v !== "").length === 1, {
    message: "text layer must set exactly one of `binds`, `text` or `lines`",
  });

export const shapeLayerSchema = layerCommon.extend({
  type: z.literal("shape"),
  // "ribbon" is a name-plate banner: a horizontal band with a V-notch cut into
  // each end (the classic pennant/award look).
  kind: z.enum(["rect", "ellipse", "line", "ribbon"]),
  w: z.number().positive(),
  h: z.number().positive(),
  cornerRadius: z.number().min(0).optional(), // rect only
  // Depth of the ribbon's end notches, in px. Defaults to h/2 (a 45° cut).
  notch: z.number().min(0).optional(), // ribbon only
  fill: z.union([hexColor, z.literal("none")]).default("none"),
  // Vertical/horizontal two-stop gradient. Takes precedence over `fill` when
  // present. Stops accept alpha, so a shape can fade to nothing — that's how a
  // photo is blended into the page background behind a block of text.
  fillGradient: z
    .object({
      from: hexColorAlpha,
      to: hexColorAlpha,
      direction: z.enum(["vertical", "horizontal"]).default("vertical"),
    })
    .optional(),
  stroke: z
    .object({
      width: z.number().positive(),
      color: hexColor,
      dash: z.array(z.number()).optional(),
    })
    .optional(),
  // Soft halo around the shape (a canvas shadow with no offset) — e.g. a
  // glowing neon rule. Same meaning as the text layer's `glow`.
  glow: z
    .object({
      color: hexColor,
      blur: z.number().min(0).max(300),
      opacity: z.number().min(0).max(1).default(1),
    })
    .optional(),
});

// A month calendar laid out on a 7-column grid within [w × h]. The renderer
// computes the real weekday layout from `year`+`month`, so columns always
// line up and dates are correct — no per-cell layers to hand-place. A heart is
// drawn on `highlightDay` (a birthday, anniversary…). At runtime the customer's
// date-of-birth picker overrides year/month/highlightDay via applyAdjustments.
export const calendarLayerSchema = layerCommon.extend({
  type: z.literal("calendar"),
  // Presentation:
  //   "grid"  — a full month grid, heart on `highlightDay`
  //   "day"   — a tear-off day card: month label above a large day number
  //   "month" — just the month name, as a free-standing label
  //   "year"  — just the four-digit year, as a free-standing label
  // All read the same year/month/highlightDay, so one date-of-birth picker
  // drives every style — a design can place the month and year on their own
  // (any size or position) and they still follow the picker.
  variant: z.enum(["grid", "day", "month", "year"]).default("grid"),
  w: z.number().positive(),
  h: z.number().positive(),
  year: z.number().int().min(1900).max(2200),
  month: z.number().int().min(1).max(12), // 1 = January
  // Optional override; when absent the renderer derives the month name from
  // `month` (so the date-of-birth picker updates it automatically).
  title: z.string().optional(),
  // Use the 3-letter month ("Feb" rather than "February"). Composes with
  // titleUppercase — set both for the poster-style "FEB".
  titleAbbrev: z.boolean().default(false),
  titleUppercase: z.boolean().default(false),
  // Set the month name in lower case ("october"), for handwritten styles.
  titleLowercase: z.boolean().default(false),
  // Slant the month label (and the year beside it) — e.g. a bold italic "April".
  titleItalic: z.boolean().default(false),
  // "grid"/"month": put the year on the month label itself, joined by this
  // string — " - " gives "October - 2009" as one centred title. Reads `year`,
  // so the date-of-birth picker updates it.
  titleYearJoin: z.string().max(8).optional(),
  // Tracking for the month label, in px at this doc's resolution — the airy
  // "S E P T E M B E R" spacing printed calendars set their month name in.
  titleLetterSpacing: z.number().min(-30).max(80).default(0),
  // "grid" only: print dates as two digits ("01", "02" … "09"), the way many
  // printed calendars set them.
  zeroPad: z.boolean().default(false),
  weekdayLabels: z.array(z.string()).length(7).default(["S", "M", "T", "W", "T", "F", "S"]),
  highlightDay: z.number().int().min(1).max(31).optional(),
  // How `highlightDay` is marked in the "grid" variant:
  //   "heart"    — the heart glyph replaces the date number
  //   "heartDay" — the date number is drawn *on top of* the heart
  //   "circle"   — a filled disc behind the date number
  //   "ring"     — a hollow outline circle around the date number
  //   "heartShape" — like "heartDay", but the heart is drawn as a vector shape
  //                  (wider than tall, softly lit) instead of the font's ♥
  //                  glyph, so it looks the same on every device
  //   "heartOutline" — a hollow, softly glowing heart (a neon sign) around the
  //                  date number, which keeps its normal colour
  highlightStyle: z.enum(["heart", "heartDay", "circle", "ring", "heartShape", "heartOutline"]).default("heart"),
  // Draw the date number on top of the marker. Turn it off for a design whose
  // marker stands in for the date (a bare heart on the day, no number) —
  // "heart" already replaces the number, so this only affects the others.
  highlightShowDate: z.boolean().default(true),
  // "grid" only: which day the week's first column is. A Monday start puts
  // Sunday in the last column (weekdayLabels must be ordered to match), and
  // sundayColor follows it there.
  weekStart: z.enum(["sunday", "monday"]).default("sunday"),
  // Explicit size for the "heartDay" marker glyph (for "heartShape": the
  // heart's width; for "heart": the replacing glyph, still kept within its
  // row). Absent, it's derived from
  // cellSizePx and clamped to the row height — which caps the heart at barely
  // wider than a two-digit date. Setting it opts into a marker box of its own,
  // so the heart can be drawn larger than the row it sits in.
  highlightSizePx: z.number().positive().optional(),
  // Nudge the marker down (or up) from the cell's centre, in px. A heart typed
  // into a cell as an emoji sits on the baseline rather than centred, so a
  // design can carry it lower than the date numbers around it.
  highlightOffsetY: z.number().min(-200).max(200).default(0),
  // "grid" only: alignment of the month label above the grid.
  titleAlign: z.enum(["left", "center", "right"]).default("center"),
  // "grid" only: also draw the four-digit year on the title line, at the
  // opposite end from the month label ("September ⋯ 2022"). Reads `year`, so
  // the date-of-birth picker moves it along with the month — which a separate
  // static text layer could not do.
  showYear: z.boolean().default(false),
  // "grid" only: draw the month label above the grid. Turn it off when the
  // month/year are laid out as separate "month"/"year" calendar layers; the
  // weekday band then starts at the top of the box.
  showTitle: z.boolean().default(true),
  // "grid" only: explicit height of the weekday band, so the gap down to the
  // first row of dates can match a design. Falls back to headerSizePx * 2.
  headerBandPx: z.number().positive().optional(),
  // "grid" only: fill the empty cells before the 1st with the previous month's
  // closing dates, drawn faded (the "31" under Sunday on a printed calendar).
  showLeadingDays: z.boolean().default(false),
  leadingDaysOpacity: z.number().min(0).max(1).default(0.4),
  // "grid" only: recolours the Sunday column (header + dates), e.g. red.
  sundayColor: hexColor.optional(),
  // Apply sundayColor to the weekday label only ("SUN" in blue over white
  // dates), not the Sunday dates below it.
  sundayHeaderOnly: z.boolean().default(false),
  font: z.string(), // grid dates ("grid") / the big day number ("day")
  // "grid" only: a separate face for the weekday letters (e.g. serif initials
  // over sans dates). Falls back to `font`.
  headerFont: z.string().optional(),
  titleFont: z.string(), // the month label — a script face in "grid", a sans in "day"
  titleSizePx: z.number().positive(),
  // "day" variant: explicit height of the month-label band, so the text can be
  // aligned to a background artwork's header instead of being derived from the
  // font size. Falls back to titleSizePx * 2.2.
  titleBandPx: z.number().positive().optional(),
  headerSizePx: z.number().positive(), // weekday letters ("grid" only)
  cellSizePx: z.number().positive(), // date cell size ("grid") / day-number size ("day")
  // Per-role weights, so a bold month label can sit over bold weekday letters
  // and regular date numbers without needing three separate font families.
  titleWeight: z.number().min(100).max(900).default(400),
  headerWeight: z.number().min(100).max(900).default(400),
  weight: z.number().min(100).max(900).default(400), // date numbers
  color: hexColor, // date numbers
  titleColor: hexColor,
  headerColor: hexColor,
  heartColor: hexColor.default("#E23B3B"),
  // Colour of the date number when it's drawn over the heart/disc.
  highlightTextColor: hexColor.default("#FFFFFF"),
});

export const layerSchema = z.discriminatedUnion("type", [
  imageLayerSchema,
  photoSlotLayerSchema,
  textLayerSchema,
  shapeLayerSchema,
  calendarLayerSchema,
]);

export const fieldSchema = z.object({
  key: fieldKey,
  label: z.string(),
  type: z.literal("text"),
  // Raised from the PRD §6.3 cap of 80 — short fields (names, dates) still stay
  // small via their own maxLen, but a message/letter field needs real room.
  maxLen: z.number().min(1).max(800),
  required: z.boolean().default(false),
  default: z.string().default(""),
});

// Alternative photo arrangements for the same design (e.g. "8 photos" vs
// "4 photos, larger"). The `layers` array holds the default arrangement; each
// entry here is a swap-in set of photo slots the customer can pick instead.
// Choosing one replaces the design's photo slots and changes how many photos
// the collage takes — so a merchant can offer "fewer, bigger" without a new
// template.
export const photoLayoutSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  label: z.string().min(1).max(40),
  slots: z.array(photoSlotLayerSchema).min(1).max(40),
});

export type PhotoLayout = z.infer<typeof photoLayoutSchema>;

export const templateSchema = z
  .object({
    schema: z.literal(1),
    meta: z.object({
      name: z.string().min(2).max(80),
      occasion: z.array(z.string()),
    }),
    canvas: z.object({
      widthMm: z.number().positive(),
      heightMm: z.number().positive(),
      dpi: z.number().min(150).max(600),
      bleedMm: z.number().min(0),
      widthPx: z.number().int().positive(),
      heightPx: z.number().int().positive(),
      background: hexColor,
    }),
    inputs: z.object({
      photos: z
        .object({ min: z.number().int().positive(), max: z.number().int().positive() })
        .refine((p) => p.min === p.max, "v1 rule: inputs.photos.min must equal max"),
      fields: z.array(fieldSchema),
    }),
    layers: z.array(layerSchema).min(1).max(60),
    photoLayouts: z.array(photoLayoutSchema).optional(),
  })
  .superRefine((doc, ctx) => {
    const ids = new Set<string>();
    for (const layer of doc.layers) {
      if (ids.has(layer.id)) {
        ctx.addIssue({ code: "custom", message: `duplicate layer id "${layer.id}"`, path: ["layers"] });
      }
      ids.add(layer.id);
    }

    // Each alternative layout: unique ids within the layout, and none may
    // collide with a non-photo layer id (they're spliced into `layers` at use).
    const nonPhotoIds = new Set(doc.layers.filter((l) => l.type !== "photoSlot").map((l) => l.id));
    const layoutIds = new Set<string>();
    for (const layout of doc.photoLayouts ?? []) {
      if (layoutIds.has(layout.id)) {
        ctx.addIssue({ code: "custom", message: `duplicate photoLayout id "${layout.id}"`, path: ["photoLayouts"] });
      }
      layoutIds.add(layout.id);
      const slotIds = new Set<string>();
      for (const slot of layout.slots) {
        if (slotIds.has(slot.id) || nonPhotoIds.has(slot.id)) {
          ctx.addIssue({
            code: "custom",
            message: `photoLayout "${layout.id}" slot id "${slot.id}" is duplicated or collides with a layer id`,
            path: ["photoLayouts"],
          });
        }
        slotIds.add(slot.id);
      }
    }

    const fieldKeys = new Set(doc.inputs.fields.map((f) => f.key));
    if (fieldKeys.size !== doc.inputs.fields.length) {
      ctx.addIssue({ code: "custom", message: "duplicate field keys in inputs.fields", path: ["inputs", "fields"] });
    }
    for (const layer of doc.layers) {
      if (layer.type !== "text") continue;
      for (const key of [layer.binds, ...(layer.lines ?? []).map((l) => l.binds)]) {
        if (key && !fieldKeys.has(key)) {
          ctx.addIssue({
            code: "custom",
            message: `text layer "${layer.id}" binds to missing field "${key}"`,
            path: ["layers"],
          });
        }
      }
    }

    const slotCount = doc.layers.filter((l) => l.type === "photoSlot").length;
    if (slotCount < 1) {
      ctx.addIssue({ code: "custom", message: "template needs at least 1 photoSlot layer", path: ["layers"] });
    }
    if (doc.inputs.photos.min !== slotCount) {
      ctx.addIssue({
        code: "custom",
        message: `inputs.photos.min/max (${doc.inputs.photos.min}) must equal the photoSlot count (${slotCount})`,
        path: ["inputs", "photos"],
      });
    }
  });

export type TemplateDoc = z.infer<typeof templateSchema>;
export type Layer = z.infer<typeof layerSchema>;
export type ImageLayer = z.infer<typeof imageLayerSchema>;
export type PhotoSlotLayer = z.infer<typeof photoSlotLayerSchema>;
export type TextLayer = z.infer<typeof textLayerSchema>;
export type ShapeLayer = z.infer<typeof shapeLayerSchema>;
export type CalendarLayer = z.infer<typeof calendarLayerSchema>;
export type Field = z.infer<typeof fieldSchema>;

export function parseTemplate(doc: unknown): TemplateDoc {
  return templateSchema.parse(doc);
}
