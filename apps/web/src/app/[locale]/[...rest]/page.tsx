import { notFound } from 'next/navigation'

/** Every path of a language that no page serves shows the not-found page in that language. */
export default function UnknownPage(): never {
  notFound()
}
