/** A contract that came back from the other side: the differences are tracked changes, and a reviewer
 *  has commented on the ones that matter. It opens as a page of your own. */
import { compare } from './compare.js';

const sent = `# Master Services Agreement

This agreement is between {{Client}} (the “Client”) and {{Provider}} (the “Provider”), from {{Start date}}.

## 1. Services

The Provider hosts and maintains the document platform described in Schedule A, and answers support requests within one business day.

## 2. Fees

| Service | Monthly fee | Notice |
| --- | --- | --- |
| Platform | $4,000 | 30 days |
| Support | $1,200 | 30 days |

Invoices are due 30 days after receipt. Fees do not change during the first twelve months.

## 3. Data

The Client owns its documents. The Provider processes them only to provide the services.

The Provider reports a data breach to the Client within 24 hours after it becomes aware of it.

## 4. Liability

The total liability of each party is limited to the fees paid in the twelve months before the claim.

## 5. Term

The agreement runs for one year and renews for another year, unless a party ends it with 60 days’ notice.
`;
const back = [
  ['| Platform | $4,000 | 30 days |', '| Platform | $4,600 | 30 days |'],
  ['due 30 days after receipt. Fees do not change during the first twelve months.', 'due 10 days after receipt.'],
  ['only to provide the services.', 'to provide the services and to improve its products.'],
  ['within 24 hours after it becomes aware of it', 'without undue delay'],
  ['in the twelve months before the claim', 'in the month before the claim'],
  ['with 60 days’ notice.', 'with 180 days’ notice.'],
];
const notes = [
  ['10', 'Payment moves from 30 days to 10, and the promise of stable fees is gone.'],
  ['improve its products', 'This lets the Provider use your documents for its own products. The old text did not.'],
  ['month', 'The cap drops from twelve months of fees to one. At these fees that is $5,800.'],
];

/** Fills `ed` with the contract, unless it already has one. */
export function contract(ed) {
  if (ed.doc.text(0)) return;
  ed.setContent(sent);
  compare(
    ed,
    back.reduce((t, [a, b]) => t.replace(a, b), sent),
    { name: 'ada, for the Provider' },
  );
  const { comments, doc } = ed;
  const me = comments.me;
  comments.me = 'ai:Reviewer';
  for (const [words, text] of notes)
    for (let id = 0; id !== null; id = doc.next(id)) {
      const at = doc.text(id).lastIndexOf(words);
      if (at < 0) continue;
      doc.select(id, at, id, at + words.length);
      ed.st = null;
      comments.add(text);
      break;
    }
  comments.me = me;
  doc.select(0, 0);
  ed.st = null;
}
