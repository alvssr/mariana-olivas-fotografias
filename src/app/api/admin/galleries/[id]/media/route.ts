import {
  adminGalleryMedia as listHandler,
  deleteAdminGalleryMedia as deleteHandler,
} from "@/presentation/http/handlers";

export async function GET(request: Request) {
  return listHandler(request);
}

export async function DELETE(request: Request) {
  return deleteHandler(request);
}
