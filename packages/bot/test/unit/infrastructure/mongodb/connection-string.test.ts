import { MongoClient } from 'mongodb'

import { withoutIgnoredOptions } from '../../../../src/infrastructure/mongodb/connection-string'

const HOSTS = 'mongodb://user:p%40ss@one:27017,two:27017/news'

describe('withoutIgnoredOptions', () => {
  it.each([
    `${HOSTS}?useNewUrlParser=true`,
    `${HOSTS}?useUnifiedTopology=true&useNewUrlParser=true`,
    `${HOSTS}?USENEWURLPARSER=false&useunifiedtopology`
  ])('drops the ignored options and the empty list left after them: %s', (uri) => {
    expect(withoutIgnoredOptions(uri)).toBe(HOSTS)
  })

  it('keeps every other option as it was written, in its place', () => {
    const uri =
      'mongodb+srv://u:p@cluster0.example.net/?retryWrites=true&useNewUrlParser=true&w=majority&appName=Cluster0'
    expect(withoutIgnoredOptions(uri)).toBe(
      'mongodb+srv://u:p@cluster0.example.net/?retryWrites=true&w=majority&appName=Cluster0'
    )
  })

  it.each([
    HOSTS,
    `${HOSTS}?`,
    `${HOSTS}?retryWrites=true&w=majority`,
    'mongodb://u:useNewUrlParser=true@host/news',
    'mongodb://u:a?useNewUrlParser=true@host/news',
    `${HOSTS}?appName=useNewUrlParser`,
    'mongodb://one:27017/news',
    'not a connection string'
  ])('gives back a connection string without them unchanged: %s', (uri) => {
    expect(withoutIgnoredOptions(uri)).toBe(uri)
  })

  it('gives the driver a connection string that it takes, and that it refused before', () => {
    const uri = 'mongodb://host:27017/news?useNewUrlParser=true&useUnifiedTopology=true'
    expect(() => new MongoClient(uri)).toThrow('unsupported options')
    expect(new MongoClient(withoutIgnoredOptions(uri)).options.dbName).toBe('news')
  })
})
