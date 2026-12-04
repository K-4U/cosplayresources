// The package's main entry also pulls in Node's `stream` (for its stream helper), which a browser bundle cannot have.
// The counting function itself is a separate, dependency-free file: import that one, typed like the package.
declare module 'reading-time/lib/reading-time' {
  import readingTime from 'reading-time'
  export default readingTime
}
