import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { CreateSpaceDto } from './create-space.dto';

export class EditSpaceDto extends CreateSpaceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  version: string;
}
