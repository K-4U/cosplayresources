declare module 'virtual:e2e-schema-policy' {
  type Op = 'create' | 'read' | 'update' | 'delete'
  type Rule = {strategy: string; groups: string[]; ops: Op[]}
  const policy: Record<string, {rules: Rule[]; disabledOps: string[]}>
  export default policy
}
