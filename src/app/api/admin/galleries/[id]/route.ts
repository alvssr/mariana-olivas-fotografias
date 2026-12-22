import {
  updateGallery as updateHandler,
  deleteAdminGallery as deleteHandler,
} from "@/presentation/http/handlers";
export { previewAdminGalleryArchive as GET } from "@/presentation/http/galleries-handlers";

export async function PATCH(request: Request) {
  return updateHandler(request);
}

export async function DELETE(request: Request) {
  return deleteHandler(request);
}
