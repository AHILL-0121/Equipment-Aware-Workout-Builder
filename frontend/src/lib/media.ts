import { Gender } from "./schemas";

export const COMMON_TRAINER_FEMALE_IMAGE = "/images/common-trainer.png.png";
export const COMMON_TRAINER_MALE_IMAGE = "/images/common-trainer.png";
export const COMMON_TRAINEE_FEMALE_IMAGE = "/images/common-trainee.png.png";
export const COMMON_TRAINEE_MALE_IMAGE = "/images/common-trainee.png";

/**
 * Returns the exact role- and gender-matched static image from /public/images/.
 * Female assets use *.png.png; Male assets use *.png.
 */
export function getProfileImage(
  role: "trainer" | "trainee",
  gender: Gender
): string {
  if (role === "trainer") {
    return gender === "female"
      ? COMMON_TRAINER_FEMALE_IMAGE
      : COMMON_TRAINER_MALE_IMAGE;
  }
  return gender === "female"
    ? COMMON_TRAINEE_FEMALE_IMAGE
    : COMMON_TRAINEE_MALE_IMAGE;
}
