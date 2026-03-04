import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { hello } from '@ultimate-monorepo/utils';
import { HttpStatus } from '@ultimate-monorepo/types';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
