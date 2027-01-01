import type { Object3D } from 'three';
import type { HouseHeadHandle } from '../character/HouseHead';
import { onGround } from '../fx/burst';
import { strike } from '../fx/impact';
import type { Ground } from '../ground/ground';
import { clockMs } from '../motion/playing';
import type { Vec3 } from '../vec3';
import { landingPose } from './thrown';

/** Nobody runs this far from their landing before the body is back with them: a gather or a reconnect moved them. */
const MOVED = 10;

/** Holds one player's drawn body where it was thrown to. The player themselves, their pose on the wire and the camera go on. */
export class LandingHold {
  private down: { readonly x: number; readonly y: number; readonly z: number; readonly ry: number; readonly at: number } | null = null;

  land(ground: Ground, { x, y, z }: Vec3, ry: number): void {
    if (ground.isWater(x, z) || !strike('impactPlayer', onGround(ground.heightAt, x, z))) return;
    this.down = { x, y, z, ry, at: clockMs() };
  }

  /** Call once `body` stands where the player is this frame. */
  draw(body: Object3D, head: HouseHeadHandle | null, delta: number): void {
    if (!this.down) return;
    const { x, y, z, ry, at } = this.down;
    const pose = landingPose(clockMs() - at, delta * 1000);
    const { position } = body;
    if (!pose || Math.hypot(position.x - x, position.z - z) > MOVED) return this.stop(head);
    position.set(position.x + (x - position.x) * pose.back, position.y + (y - position.y) * pose.back, position.z + (z - position.z) * pose.back);
    if (pose.back === 1) body.rotation.y = ry;
    head?.press(pose.tall, pose.tint);
  }

  stop(head: HouseHeadHandle | null): void {
    if (!this.down) return;
    this.down = null;
    head?.press(1, 0);
  }
}
