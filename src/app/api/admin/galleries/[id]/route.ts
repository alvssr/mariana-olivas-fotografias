import {
  updateGallery as updateHandler,
  deleteAdminGallery as deleteHandler,
} from "@/presentation/http/handlers";

export async function PATCH(request: Request) {
  return updateHandler(request);
}

export async function DELETE(request: Request) {
  return deleteHandler(request);
}
