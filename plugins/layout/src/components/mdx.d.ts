declare module '*.mdx' {
  const Document: import('react').ComponentType<{components:Record<string,import('react').ComponentType>}>
  export default Document
}
