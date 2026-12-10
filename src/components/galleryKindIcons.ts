import AccountGroupOutlineIcon from 'vue-material-design-icons/AccountGroupOutline.vue'
import CameraOutlineIcon from 'vue-material-design-icons/CameraOutline.vue'
import CheckboxMultipleMarkedOutlineIcon from 'vue-material-design-icons/CheckboxMultipleMarkedOutline.vue'
import CommentMultipleOutlineIcon from 'vue-material-design-icons/CommentMultipleOutline.vue'
import ImageMultipleIcon from 'vue-material-design-icons/ImageMultiple.vue'
import PackageVariantClosedIcon from 'vue-material-design-icons/PackageVariantClosed.vue'
import TrayArrowDownIcon from 'vue-material-design-icons/TrayArrowDown.vue'
import TuneVariantIcon from 'vue-material-design-icons/TuneVariant.vue'

/** One icon per gallery kind, shared by the kind chip and cover placeholders. */
export const galleryKindIcons = {
	delivery: PackageVariantClosedIcon,
	showcase: ImageMultipleIcon,
	selection: CheckboxMultipleMarkedOutlineIcon,
	proofing: CommentMultipleOutlineIcon,
	uploads: TrayArrowDownIcon,
	event: AccountGroupOutlineIcon,
	photobooth: CameraOutlineIcon,
	custom: TuneVariantIcon,
}
