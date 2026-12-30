import type { CaseText } from '../repository'

/** An English sentence, with its Vietnamese under it once that is told. */
export function TextLine({ text }: { text: CaseText }) {
  return (
    <span className="case-text">
      <span lang="en">{text.en}</span>
      {text.vi && (
        <span className="card-meta" lang="vi">
          {text.vi}
        </span>
      )}
    </span>
  )
}
