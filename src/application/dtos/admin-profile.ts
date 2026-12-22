import { z } from "zod";

export const changeAdminPasswordInputSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(15, "Use ao menos 15 caracteres na nova senha.").max(1024),
}).refine(({ currentPassword, newPassword }) => currentPassword !== newPassword, {
  path: ["newPassword"],
  message: "A nova senha deve ser diferente da senha atual.",
});
