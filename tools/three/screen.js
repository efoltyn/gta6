// The buffer the screen's picture is drawn in, for Safari.
//
// Safari tells its garbage collector, on every frame it shows, that the page
// has just allocated the whole canvas again: pixels x (4 colour + 4 depth) x 4
// samples (WebKit 2.52 and 2.54, WebGLRenderingContextBase::updateMemoryCost).
// A phone's picture is 10 to 20 MB of that, 60 times a second, and each 50 MB
// or so buys a full collection of the whole heap. So there the canvas has
// colour only, one sample, 4 bytes a pixel, and the game draws in a buffer of
// its own with the samples and the depth, resolved to the canvas once the
// frame's task ends. That is what the browser does behind an antialiased
// canvas anyway: the same buffers, the same picture.
//
// Everybody else goes on binding `null` for the screen and gets this buffer.
export function screenContext( canvas, params ) {
	const gl = canvas.getContext( 'webgl2', { alpha: true, depth: false, stencil: false, antialias: false,
		powerPreference: params.powerPreference || 'default' } );
	if ( gl === null ) return null;
	const bind = gl.bindFramebuffer.bind( gl ), buffers = gl.drawBuffers.bind( gl );
	let own = null, colour = null, depth = null, wide = 0, high = 0, draw = null, read = null;
	let renderer = null, waiting = false;

	function size() {
		wide = gl.drawingBufferWidth; high = gl.drawingBufferHeight;
		for ( const [ buffer, format ] of [ [ colour, gl.RGBA8 ], [ depth, gl.DEPTH_COMPONENT24 ] ] ) {
			gl.bindRenderbuffer( gl.RENDERBUFFER, buffer );
			gl.renderbufferStorageMultisample( gl.RENDERBUFFER, 4, format, wide, high );
		}
		gl.bindRenderbuffer( gl.RENDERBUFFER, null );
	}
	function make() {
		own = gl.createFramebuffer(); colour = gl.createRenderbuffer(); depth = gl.createRenderbuffer();
		size();
		gl.bindFramebuffer( gl.FRAMEBUFFER, null );
		gl.framebufferRenderbuffer( gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour );
		gl.framebufferRenderbuffer( gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth );
	}
	gl.bindFramebuffer = function ( target, framebuffer ) {
		const f = framebuffer || own;
		if ( target !== gl.READ_FRAMEBUFFER ) draw = f;
		if ( target !== gl.DRAW_FRAMEBUFFER ) read = f;
		bind( target, f );
	};
	// the screen's one drawing buffer has another name here, and is the only one it can have
	gl.drawBuffers = function ( list ) {
		if ( list[ 0 ] !== gl.BACK ) buffers( list );
	};

	const spent = [ gl.DEPTH_ATTACHMENT ];
	function show() {
		if ( ! waiting ) return;
		waiting = false;
		if ( gl.isContextLost() ) return;
		const target = renderer.getRenderTarget(), cut = target ? target.scissorTest : renderer.getScissorTest();
		if ( cut ) gl.disable( gl.SCISSOR_TEST );
		bind( gl.READ_FRAMEBUFFER, own );
		gl.invalidateFramebuffer( gl.READ_FRAMEBUFFER, spent );
		bind( gl.DRAW_FRAMEBUFFER, null );
		gl.blitFramebuffer( 0, 0, wide, high, 0, 0, wide, high, gl.COLOR_BUFFER_BIT, gl.NEAREST );
		bind( gl.READ_FRAMEBUFFER, read );
		bind( gl.DRAW_FRAMEBUFFER, draw );
		if ( cut ) gl.enable( gl.SCISSOR_TEST );
	}
	function drawn() {
		if ( renderer.getRenderTarget() !== null || gl.isContextLost() ) return;
		if ( wide !== gl.drawingBufferWidth || high !== gl.drawingBufferHeight ) size();
		if ( ! waiting ) { waiting = true; queueMicrotask( show ); }
	}

	make();
	canvas.addEventListener( 'webglcontextrestored', make );		// (before three's own, which begins by asking for the screen)
	return { gl, attach( r ) {
		renderer = r;
		for ( const name of [ 'render', 'clear' ] ) {
			const f = r[ name ];
			r[ name ] = function ( a, b, c ) { drawn(); return f.call( r, a, b, c ); };
		}
		r.showScreen = show;		// for whoever copies the canvas in the task that drew it
	} };
}
