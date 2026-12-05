import {
  Column,
  Entity,
  JoinTable,
  ManyToMany,
  OneToMany,
  OneToOne,
} from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { RoleEntity } from '../../roles/entities/role.entity.js';
import type { Relation } from 'typeorm';
import { UserTokenEntity } from '../../auth/entities/auth.entity.js';
import { OAuthAccountEntity } from '../../auth/entities/oauth-account.entity.js';
import { PartnerEntity } from '../../partners/entities/partner.entity.js';
import { BookingEntity } from '../../bookings/entities/booking.entity.js';
import { BookingStatusHistoryEntity } from '../../bookings/entities/booking-status-history.entity.js';
import { ReviewEntity } from '../../reviews/entities/review.entity.js';

@Entity('users')
export class UserEntity extends BaseEntity {
  @Column({ type: 'varchar' })
  email!: string;

  @Column({ type: 'varchar', select: false })
  password_hash!: string;

  @Column({ type: 'varchar' })
  full_name!: string;

  @Column({ type: 'varchar', nullable: true })
  phone!: string | null;

  @Column({ type: 'text', nullable: true })
  avatar_url?: string | null;

  @Column({ type: 'boolean', default: false })
  is_email_verified!: boolean;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @ManyToMany(() => RoleEntity, (role) => role.users)
  @JoinTable({
    name: 'user_roles',
    joinColumn: {
      name: 'user_id',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'role_id',
      referencedColumnName: 'id',
    },
  })
  roles!: Relation<RoleEntity[]>;

  @OneToMany(() => UserTokenEntity, (token) => token.user)
  tokens!: Relation<UserTokenEntity[]>;

  @OneToMany(() => OAuthAccountEntity, (account) => account.user)
  oauth_accounts!: Relation<OAuthAccountEntity[]>;

  // partner
  @OneToOne(() => PartnerEntity, (partner) => partner.user)
  partner_profile?: Relation<PartnerEntity>;

  // bookings
  @OneToMany(() => BookingEntity, (booking) => booking.customer)
  bookings!: Relation<BookingEntity[]>;

  // booking status history
  @OneToMany(
    () => BookingStatusHistoryEntity,
    (history) => history.changed_by_user,
  )
  booking_status_changes!: Relation<BookingStatusHistoryEntity[]>;

  // reviews
  @OneToMany(() => ReviewEntity, (review) => review.customer)
  reviews!: Relation<ReviewEntity[]>;
}
