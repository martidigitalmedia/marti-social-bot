// Renders everything an Instagram post needs, into media/<post id>/:
//   slide-1.jpg … slide-N.jpg   swipe carousel (posted on the post's date, 7 AM)
//   reel.mp4                    reel (posted the next day, 6:45 PM)
//   story-teaser.jpg            evening before, 6:45 PM
//   story-newpost.jpg           post day, 7 AM (after the carousel)
//   story-quiz.jpg              post day, 6:45 PM (only if the post has "story_quiz")
//   story-answer.jpg            next day, 7 AM (only if the post has "story_quiz")
//   story-cta.jpg               next day, 6:45 PM (free-audit lead story: "DM us AUDIT")
// Style test: weeks alternate between "classic" (navy + gold) and "topic" (colour by topic),
// counted from Monday 2026-12-14. The style is saved on the post as "style".
// Usage: node tools/build.cjs                 only posts that have no media yet
//        node tools/build.cjs <post id>       (re)build one post
//        node tools/build.cjs --no-reel       skip reels (fast preview)
const fs = require("node:fs");
const path = require("node:path");
const studio = require("./studio.cjs");

const ROOT = path.join(__dirname, "..");
const QUEUE = path.join(ROOT, "posts.json");
const TEST_START = "2026-12-14";
const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function styleFor(date) {
  const weeks = Math.floor((Date.parse(date + "T00:00:00Z") - Date.parse(TEST_START + "T00:00:00Z")) / (7 * 864e5));
  return weeks % 2 === 0 ? "classic" : "topic";
}

async function build(p, { reel = true } = {}) {
  const style = p.style || styleFor(p.date);
  const q = { ...p, theme_color: p.theme_color || (style === "classic" ? "classic" : undefined) };  // a post can pick its look (gold / sunset)
  const rel = `media/${p.id}`, dir = path.join(ROOT, rel);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const slides = await studio.carouselSlides(q);
  if (slides.length < 2 || slides.length > 10) throw new Error(`${p.id}: carousel needs 2-10 slides, got ${slides.length}`);
  const media = { slides: [], stories: {} };
  for (const [i, svg] of slides.entries()) { await studio.jpg(svg, path.join(dir, `slide-${i + 1}.jpg`)); media.slides.push(`${rel}/slide-${i + 1}.jpg`); }
  const st = await studio.stories(q);
  await studio.jpg(st.teaser, path.join(dir, "story-teaser.jpg")); media.stories.teaser = `${rel}/story-teaser.jpg`;
  await studio.newPostStory(q, path.join(dir, "slide-1.jpg"), path.join(dir, "story-newpost.jpg")); media.stories.newpost = `${rel}/story-newpost.jpg`;
  if (p.story_quiz) {
    await studio.jpg(st.quiz, path.join(dir, "story-quiz.jpg")); media.stories.quiz = `${rel}/story-quiz.jpg`;
    await studio.jpg(st.answer, path.join(dir, "story-answer.jpg")); media.stories.answer = `${rel}/story-answer.jpg`;
  }
  await studio.jpg(st.cta, path.join(dir, "story-cta.jpg")); media.stories.cta = `${rel}/story-cta.jpg`;
  if (reel) { await studio.reel(q, path.join(dir, "reel.mp4")); media.reel = `${rel}/reel.mp4`; }
  p.style = style;
  p.format = "carousel";
  p.media = media;
  p.image = media.slides[0];
  console.log(`${p.id}: ${style}, ${media.slides.length} slides, ${Object.keys(media.stories).length} stories${media.reel ? ", reel" : ""}`);
}

(async () => {
  const args = process.argv.slice(2);
  const only = args.find((a) => !a.startsWith("--"));
  const reel = !args.includes("--no-reel");
  const posts = JSON.parse(fs.readFileSync(QUEUE, "utf8"));
  const want = posts.filter((p) => p.platform === "instagram" && p.card?.items?.length && !["founder", "hero"].includes(p.type)
    && (only ? p.id === only : !p.posted && !p.media && p.date >= todayIST()));
  if (!want.length) console.log(only ? `no Instagram post with id ${only}` : "nothing to build: every upcoming Instagram post already has media");
  for (const p of want) {
    await build(p, { reel });
    fs.writeFileSync(QUEUE, JSON.stringify(posts, null, 1) + "\n", "utf8");
  }
})().catch((e) => { console.error(e); process.exit(1); });
