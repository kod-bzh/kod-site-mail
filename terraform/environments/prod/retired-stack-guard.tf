# The former production compute stack was replaced by Proxmox on 2026-11-30.
# Shared S3, registry and TEM resources remain in use. Never destroy this state.
variable "allow_retired_scaleway_stack" {
  type        = bool
  default     = false
  description = "Emergency operator override; old compute must not be recreated."
}

resource "terraform_data" "retired_stack_guard" {
  lifecycle {
    precondition {
      condition     = var.allow_retired_scaleway_stack
      error_message = "Production moved to Proxmox. This retired Terraform stack must not recreate compute or destroy the retained S3/registry/TEM resources."
    }
  }
}
