//! A line's width is in output pixels. The rasterizer measures a face's
//! depth slope in render-target pixels, so one pixel covers only half the
//! width at 2× supersampling. Select the corresponding depth bias at draw
//! time, using the size the device actually allocated. No change at 1×.

use std::collections::HashMap;
use std::sync::Mutex;
use wgpu::{Device, RenderPipeline, RenderPipelineDescriptor};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) enum Scale {
    #[default]
    Native,
    OneAndAHalf,
    Double,
}

impl Scale {
    pub fn from_size([w, h]: [f32; 2], [x, y]: [u32; 2]) -> Self {
        // Closest of the three view settings. Rounding a side to a whole
        // pixel and the texture budget can both change the actual factor.
        let ratio = (x as f32 / w.max(1.0)).min(y as f32 / h.max(1.0));
        if ratio >= 1.75 {
            Self::Double
        } else if ratio >= 1.25 {
            Self::OneAndAHalf
        } else {
            Self::Native
        }
    }

    pub fn factor(self) -> f32 {
        match self {
            Self::Native => 1.0,
            Self::OneAndAHalf => 1.5,
            Self::Double => 2.0,
        }
    }
}

#[derive(Default)]
pub(super) struct Pipelines(HashMap<RenderPipeline, [RenderPipeline; 2]>);

impl Pipelines {
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn pick<'a>(&'a self, pipeline: &'a RenderPipeline, scale: Scale) -> &'a RenderPipeline {
        let index = match scale {
            Scale::Native => return pipeline,
            Scale::OneAndAHalf => 0,
            Scale::Double => 1,
        };
        self.0.get(pipeline).map_or(pipeline, |pair| &pair[index])
    }
}

/// Renderer startup builds independent groups of pipelines concurrently.
/// Only inserting the completed handles requires the lock.
#[derive(Default)]
pub(super) struct Builder(Mutex<Pipelines>);

impl Builder {
    pub fn create(&self, device: &Device, desc: &RenderPipelineDescriptor<'_>) -> RenderPipeline {
        let base = device.create_render_pipeline(desc);
        let Some(depth) = &desc.depth_stencil else { return base };
        let slope = depth.bias.slope_scale;
        // Only the Vulkan path has been reproduced. Leave Metal's existing
        // correction, the WebGL fallback and the other backends alone.
        if slope == 0.0 || device.adapter_info().backend != wgpu::Backend::Vulkan {
            return base;
        }
        // A highlight's bias goes toward the eye. It is not a face push.
        if super::reversed_depth(Some(depth.format)) != (slope < 0.0) {
            return base;
        }
        let variants = [Scale::OneAndAHalf, Scale::Double].map(|scale| {
            let mut adjusted = desc.clone();
            adjusted.depth_stencil = Some(wgpu::DepthStencilState { bias: super::with_slope_gain(depth.bias, scale.factor()), ..depth.clone() });
            device.create_render_pipeline(&adjusted)
        });
        let mut pipes = self.0.lock().unwrap_or_else(|e| e.into_inner());
        pipes.0.insert(base.clone(), variants);
        base
    }

    pub fn finish(self) -> Pipelines {
        self.0.into_inner().unwrap_or_else(|e| e.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::Scale;
    #[test]
    fn a_pixel_of_slope_tracks_the_frame_that_fit() {
        let size = [401., 300.];
        for (actual, want) in [([300, 225], 1.0), ([401, 300], 1.0), ([602, 450], 1.5), ([802, 600], 2.0), ([802, 450], 1.5), ([802, 300], 1.0)] {
            assert_eq!(Scale::from_size(size, actual).factor(), want);
        }
    }
}
