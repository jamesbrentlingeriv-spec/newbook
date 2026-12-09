import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGoodreadsBookDetailHtml,
  parseGoodreadsSearchHtml,
  parseGoodreadsShelfHtml
} from '../src/scrapers/goodreads.js';
import { parseAppleBooksJson } from '../src/scrapers/appleBooks.js';
import { parseOpenLibrarySearchJson, parseOpenLibrarySubjectJson } from '../src/scrapers/openLibrary.js';
import { parseWattpadJson } from '../src/scrapers/wattpad.js';
import { parseArchiveOrgJson } from '../src/scrapers/archiveOrg.js';
import { buildSearchPlan } from '../src/scrapers/index.js';

test('parseGoodreadsSearchHtml parses search rows cleanly', () => {
  const html = `
    <table>
      <tr itemtype="http://schema.org/Book">
        <td><a href="/book/show/123-test"><img class="bookCover" src="https://img.example/cover.jpg" /></a></td>
        <td>
          <a class="bookTitle" href="/book/show/123-test?from_search=true"><span itemprop="name">Sweet &amp; Sinful</span></a>
          <span itemprop="author"><a class="authorName"><span>J. Doe</span></a></span>
          <span class="minirating">4.15 avg rating &mdash; 2,340 ratings</span>
          published 2023
        </td>
      </tr>
    </table>
  `;
  const books = parseGoodreadsSearchHtml(html);
  assert.equal(books.length, 1);
  assert.equal(books[0].title, 'Sweet & Sinful');
  assert.equal(books[0].author, 'J. Doe');
  assert.equal(books[0].rating, 4.15);
  assert.equal(books[0].ratingCount, 2340);
  assert.equal(books[0].year, 2023);
  assert.equal(books[0].urls.goodreads, 'https://www.goodreads.com/book/show/123-test');
});

test('parseGoodreadsShelfHtml and parseGoodreadsBookDetailHtml parse shelf and __NEXT_DATA__', () => {
  const shelfHtml = `
    <div class="elementList">
      <a href="/book/show/99-obsidian"><img src="https://img.example/99.jpg" /></a>
      <a class="bookTitle" href="/book/show/99-obsidian">Obsidian Desire</a>
      <a class="authorName"><span>K. Star</span></a>
      <span>avg rating 4.30 — 800 ratings published 2024</span>
      <em>dark-romance</em>
    </div>
    <div class="clear"></div>
  `;
  const shelfBooks = parseGoodreadsShelfHtml(shelfHtml, 'erotica');
  assert.equal(shelfBooks.length, 1);
  assert.ok(shelfBooks[0].tags.includes('erotica'));
  assert.ok(shelfBooks[0].tags.includes('dark-romance'));

  const detailHtml = `
    <script id="__NEXT_DATA__" type="application/json">
      ${JSON.stringify({
        props: {
          pageProps: {
            apolloState: {
              'Work:1': { stats: { averageRating: 4.42, ratingsCount: 1200 } },
              'Book:1': {
                'description({"stripped":true})': 'Full steamy synopsis here.',
                imageUrl: 'https://img.example/highres.jpg',
                bookGenres: [{ genre: { name: 'Erotica' } }, { genre: { name: 'BDSM' } }],
                work: { __ref: 'Work:1' }
              }
            }
          }
        }
      })}
    </script>
  `;
  const detail = parseGoodreadsBookDetailHtml(detailHtml);
  assert.equal(detail.description, 'Full steamy synopsis here.');
  assert.equal(detail.coverUrl, 'https://img.example/highres.jpg');
  assert.deepEqual(detail.tags, ['Erotica', 'BDSM']);
  assert.equal(detail.rating, 4.42);
});

test('parseAppleBooksJson, parseOpenLibrarySearchJson, parseWattpadJson, parseArchiveOrgJson normalize properly', () => {
  const apple = parseAppleBooksJson({
    results: [
      {
        trackName: 'Midnight Vows',
        artistName: 'Elena Vance',
        description: 'Steamy rivals to lovers.',
        artworkUrl100: 'https://cdn.example/100x100bb.jpg',
        averageUserRating: 4.6,
        userRatingCount: 95,
        formattedPrice: '$4.99',
        releaseDate: '2024-05-10T07:00:00Z',
        genres: ['Erotic Romance', 'Books'],
        trackViewUrl: 'https://books.apple.com/us/book/1'
      }
    ]
  });
  assert.equal(apple[0].coverUrl, 'https://cdn.example/400x400bb.jpg');
  assert.equal(apple[0].year, 2024);

  const ol = parseOpenLibrarySearchJson({
    docs: [
      {
        key: '/works/OL1W',
        title: 'Delta of Venus',
        author_name: ['Anaïs Nin'],
        subject: ['Erotica', 'Short stories'],
        first_publish_year: 1977,
        cover_i: 12345
      }
    ]
  });
  assert.equal(ol[0].coverUrl, 'https://covers.openlibrary.org/b/id/12345-L.jpg');
  assert.equal(ol[0].urls.openLibrary, 'https://openlibrary.org/works/OL1W');

  const olSub = parseOpenLibrarySubjectJson({
    works: [{ key: '/works/OL2W', title: 'Venus in Furs', authors: [{ name: 'Sacher-Masoch' }], cover_id: 99 }]
  }, 'erotica');
  assert.equal(olSub[0].author, 'Sacher-Masoch');

  const wp = parseWattpadJson({
    stories: [
      {
        title: 'Forbidden Roommate',
        user: { fullname: 'RoseWrites' },
        description: 'Slow burn tension.',
        tags: ['steamy', 'romance'],
        mature: true,
        voteCount: 400,
        readCount: 12000,
        url: 'https://www.wattpad.com/story/1'
      }
    ]
  });
  assert.equal(wp[0].mature, true);
  assert.equal(wp[0].readCount, 12000);

  const arch = parseArchiveOrgJson({
    response: {
      docs: [
        {
          identifier: 'sample_erotica_1',
          title: 'Classic Tales',
          creator: 'Anon',
          subject: ['Erotica'],
          year: '1920',
          downloads: 500
        }
      ]
    }
  });
  assert.equal(arch[0].urls.archiveOrg, 'https://archive.org/details/sample_erotica_1');
});

test('buildSearchPlan combines criteria and AI strategy cleanly', () => {
  const plan = buildSearchPlan(
    { query: 'gothic vampire', author: 'J.R. Ward', genre: 'paranormal', tags: ['fated-mates'] },
    { searchQueries: ['gothic vampire paranormal romance'], shelfSlugs: ['paranormal-romance'] }
  );
  assert.ok(plan.queries.length >= 1 && plan.queries.length <= 3);
  assert.ok(plan.shelfSlugs.includes('paranormal-romance'));
});
