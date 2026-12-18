import { Module } from "@nestjs/common";
import { LooksModule } from "../looks/looks.module";
import { TwinModule } from "../twin/twin.module";
import { OwnController, OwnService } from "./own.module";
import { WhatsAppController } from "./whatsapp.controller";

/** Garments people bring (snap, fabric, closet) and Try-on on WhatsApp. */
@Module({
  imports: [TwinModule, LooksModule],
  controllers: [OwnController, WhatsAppController],
  providers: [OwnService],
  exports: [OwnService],
})
export class OwnModule {}
