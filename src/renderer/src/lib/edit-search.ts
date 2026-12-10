import { z } from 'zod'

export const editSearchSchema = z.object({
  input: z.string().min(1),
  output: z.string().min(1)
})

export type IEditSearch = z.infer<typeof editSearchSchema>