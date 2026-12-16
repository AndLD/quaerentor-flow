import { Controller, Get } from '@nestjs/common'
import { API_ROUTES, buildOpenApiDocument, OPENAPI_PATH, type OpenApiDocument } from '@quaerentor/contracts'

@Controller(OPENAPI_PATH)
export class OpenApiController {
  private readonly document = buildOpenApiDocument(Object.values(API_ROUTES))

  @Get()
  openApi(): OpenApiDocument {
    return this.document
  }
}
