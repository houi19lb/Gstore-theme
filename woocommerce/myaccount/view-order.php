<?php
/**
 * View Order - My Account
 *
 * Template customizado com timeline de fulfillment e upload de documentos.
 *
 * @package GStore
 * @version 1.0.0
 */

defined( 'ABSPATH' ) || exit;

$order_id = $order->get_id();

// Dados de fulfillment (lê direto do meta para funcionar sem o plugin).
$fulfillment_stage     = gstore_get_order_fulfillment_stage( $order );
$fulfillment_documents = gstore_get_order_fulfillment_documents( $order );
$required_docs         = gstore_get_order_required_documents( $order );
$doc_profile           = gstore_get_order_doc_profile( $order );

// The plugin may keep internal vault fields in the order meta. Never render
// attachment IDs, physical locations, or historical public URLs into My Account.
$safe_fulfillment_documents = array();
foreach ( is_array( $fulfillment_documents ) ? $fulfillment_documents : array() as $document ) {
	if ( ! is_array( $document ) || 'withdrawn' === ( $document['status'] ?? '' ) ) {
		continue;
	}
	$safe_fulfillment_documents[] = array(
		'id'          => isset( $document['id'] ) ? (string) $document['id'] : '',
		'doc_type'    => isset( $document['doc_type'] ) ? (string) $document['doc_type'] : '',
		'label'       => isset( $document['label'] ) ? (string) $document['label'] : '',
		'filename'    => isset( $document['filename'] ) ? (string) $document['filename'] : '',
		'mime_type'   => isset( $document['mime_type'] ) ? (string) $document['mime_type'] : '',
		'uploaded_at' => isset( $document['uploaded_at'] ) ? (string) $document['uploaded_at'] : '',
		'status'      => isset( $document['status'] ) ? (string) $document['status'] : 'pending',
		'reviewed_at' => isset( $document['reviewed_at'] ) ? (string) $document['reviewed_at'] : null,
		'review_note' => isset( $document['review_note'] ) ? (string) $document['review_note'] : null,
	);
}
$fulfillment_documents = $safe_fulfillment_documents;

$has_fulfillment = ! empty( $fulfillment_stage );
$show_fulfillment_timeline = $has_fulfillment && ! in_array( $order->get_status(), array( 'cancelled', 'refunded', 'failed' ), true );

// Definição das etapas.
$stages = array(
	'processando_pagamento'    => 'Processando Pagamento',
	'pagamento_confirmado'     => 'Pagamento Confirmado',
	'aguardando_documentacao'  => 'Aguardando Documentação',
	'processando_documentacao' => 'Verificando documentação',
	'documentacao_verificada'  => 'Documentação verificada',
	'preparando_entrega'       => 'Preparando Entrega',
	'enviado'                  => 'Enviado',
);

// Usa as mesmas etapas do painel, inclusive a ramificação de retirada.
if ( class_exists( '\GStore\Services\Fulfillment_Service' ) ) {
	$fulfillment_data = \GStore\Services\Fulfillment_Service::get_fulfillment_data( $order_id );
	$stages = $fulfillment_data['stages'];
}
unset( $stages['documentacao_negada'] );
$documentation_rejected = 'documentacao_negada' === $fulfillment_stage;
if ( $documentation_rejected ) {
	$stages['processando_documentacao'] = 'Documentação negada';
}
$can_manage_documents = $show_fulfillment_timeline && in_array( $fulfillment_stage, array( 'aguardando_documentacao', 'processando_documentacao', 'documentacao_negada' ), true );
$timeline_stage = $documentation_rejected ? 'processando_documentacao' : $fulfillment_stage;
$stage_keys   = array_keys( $stages );
$current_idx  = $has_fulfillment ? array_search( $timeline_stage, $stage_keys, true ) : -1;

// Documentos já enviados agrupados por tipo (múltiplos por tipo permitidos).
$uploaded_by_type = array();
$total_docs_count = 0;
$max_docs         = 5;
foreach ( $fulfillment_documents as $doc ) {
	$uploaded_by_type[ $doc['doc_type'] ][] = $doc;
	if ( 'rejected' !== $doc['status'] ) {
		$total_docs_count++;
	}
}
$can_upload_more = $total_docs_count < $max_docs;
?>

<div class="gstore-view-order">
	<header class="gstore-view-order__header account-detail-heading">
        <a class="gstore-view-order__back account-detail-back" href="<?php echo esc_url( wc_get_account_endpoint_url( 'orders' ) ); ?>"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M5 12h14"/></svg><?php esc_html_e( 'Voltar aos pedidos', 'gstore' ); ?></a>
        <h1><?php printf( esc_html__( 'Pedido #%s', 'gstore' ), esc_html( $order->get_order_number() ) ); ?></h1>
        <?php $account_progress = gstore_account_order_progress( $order ); ?>
        <dl class="account-detail-summary">
            <div><dt><?php esc_html_e( 'Status do pedido', 'gstore' ); ?></dt><dd><span class="gstore-account-status gstore-account-tone--<?php echo esc_attr( $account_progress['tone'] ); ?>"><?php echo esc_html( $account_progress['label'] ); ?></span></dd></div>
            <?php if ( $order->get_date_created() ) : ?><div><dt><?php esc_html_e( 'Data do pedido', 'gstore' ); ?></dt><dd><time datetime="<?php echo esc_attr( $order->get_date_created()->date( 'c' ) ); ?>"><?php echo esc_html( wc_format_datetime( $order->get_date_created(), 'd/m/Y' ) ); ?></time></dd></div><?php endif; ?>
            <div><dt><?php esc_html_e( 'Total do pedido', 'gstore' ); ?></dt><dd class="account-detail-total"><?php echo wp_kses_post( $order->get_formatted_order_total() ); ?></dd></div>
        </dl>
    </header>

	<?php if ( $has_fulfillment ) : ?>
	<?php if ( $show_fulfillment_timeline ) : ?>
	<!-- ════════════ Timeline ════════════ -->
	<section class="gstore-view-order__tracking" aria-labelledby="gstore-tracking-title">
	<h2 id="gstore-tracking-title">Etapas do pedido</h2>
	<div class="gstore-fulfillment-timeline" data-current-stage="<?php echo esc_attr( $fulfillment_stage ); ?>">
		<?php
		$i = 0;
		foreach ( $stages as $slug => $label ) :
			$is_completed = $i < $current_idx;
			$is_current   = $i === $current_idx;
			$state_class  = $is_completed ? 'is-completed' : ( $is_current ? 'is-current' : 'is-pending' );
			if ( $is_current && $documentation_rejected ) {
				$state_class .= ' is-rejected';
			}
			?>
			<div class="gstore-fulfillment-timeline__step <?php echo esc_attr( $state_class ); ?>" data-stage="<?php echo esc_attr( $slug ); ?>" <?php echo $is_current ? 'aria-current="step"' : ''; ?>>
				<div class="gstore-fulfillment-timeline__icon" aria-hidden="true">
					<?php if ( $is_completed ) : ?>
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
					<?php elseif ( $is_current ) : ?>
						<span class="gstore-fulfillment-timeline__pulse"></span>
					<?php else : ?>
						<span class="gstore-fulfillment-timeline__dot"></span>
					<?php endif; ?>
				</div>
				<span class="gstore-fulfillment-timeline__label"><?php echo esc_html( $label ); ?></span>
				<?php if ( $i < count( $stages ) - 1 ) : ?>
					<div class="gstore-fulfillment-timeline__connector <?php echo $is_completed ? 'is-filled' : ''; ?>"></div>
				<?php endif; ?>
			</div>
			<?php
			$i++;
		endforeach;
		?>
	</div>

	<p id="gstore-fulfillment-message" class="gstore-fulfillment-message<?php echo $documentation_rejected ? ' is-rejected' : ''; ?>" role="status" <?php echo ! in_array( $fulfillment_stage, array( 'processando_documentacao', 'documentacao_negada', 'documentacao_verificada', 'preparando_entrega' ), true ) ? 'hidden' : ''; ?>>
		<?php if ( $documentation_rejected ) : ?>
			Sua documentação precisa de atenção. Confira abaixo os arquivos que precisam de correção. Entre em contato com o atendente se precisar de orientação.
		<?php elseif ( 'processando_documentacao' === $fulfillment_stage ) : ?>
			Recebemos seus documentos e estamos verificando a documentação. Você pode enviar os demais arquivos necessários abaixo.
		<?php elseif ( 'documentacao_verificada' === $fulfillment_stage ) : ?>
			Documentação verificada. Em breve iniciaremos a preparação do seu pedido.
		<?php elseif ( 'preparando_entrega' === $fulfillment_stage ) : ?>
			Documentação aprovada. Estamos preparando a entrega do seu pedido.
		<?php endif; ?>
	</p>
	<a id="gstore-fulfillment-support" class="gstore-view-order__support" href="<?php echo esc_url( gstore_account_support_url() ); ?>" <?php echo ! $documentation_rejected ? 'hidden' : ''; ?>>Falar com o atendimento</a>
	</section>
	<?php endif; ?>

	<!-- ════════════ Upload de Documentos ════════════ -->
	<?php if ( $can_manage_documents ) : ?>
	<div class="gstore-fulfillment-upload" id="gstore-fulfillment-upload"
	     data-order-id="<?php echo esc_attr( $order_id ); ?>"
	     data-max-docs="<?php echo esc_attr( $max_docs ); ?>"
	     data-docs="<?php echo esc_attr( wp_json_encode( $fulfillment_documents ) ); ?>">
		<h3 class="gstore-fulfillment-upload__title">Envie seus documentos</h3>
		<p class="gstore-fulfillment-upload__desc">
			Para prosseguir com seu pedido, precisamos da sua documentação.
			Consulte os documentos necessários na nossa
			<a href="<?php echo esc_url( home_url( '/informativo/' ) ); ?>" target="_blank" rel="noopener noreferrer" class="gstore-fulfillment-upload__link">página de informações</a>.
			<br>Formatos aceitos: <strong>PDF, PNG ou JPG</strong> (máximo 10 MB por arquivo, até <?php echo esc_html( $max_docs ); ?> documentos).
		</p>

		<!-- JS renderiza a lista de docs + dropzone aqui -->
		<div id="gstore-fulfillment-docs-list"></div>
		<div id="gstore-fulfillment-dropzone-area"></div>
	</div>
	<?php endif; ?>

	<!-- Documentos já enviados (visível em todas as etapas, se houver) -->
	<?php if ( $has_fulfillment && ! empty( $fulfillment_documents ) && ! $can_manage_documents ) : ?>
	<div class="gstore-fulfillment-docs-summary">
		<h3>Documentos Enviados</h3>
		<div class="gstore-fulfillment-docs-summary__list">
			<?php foreach ( $fulfillment_documents as $doc ) :
				$status_labels = array(
					'pending'  => 'Pendente',
					'approved' => 'Aprovado',
					'rejected' => 'Negado',
				);
				?>
				<div class="gstore-fulfillment-docs-summary__item">
					<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
					<span class="gstore-fulfillment-docs-summary__name"><?php echo esc_html( $doc['label'] ); ?></span>
					<span class="gstore-fulfillment-upload__status-badge gstore-fulfillment-upload__status-badge--<?php echo esc_attr( $doc['status'] ); ?>">
						<?php echo esc_html( $status_labels[ $doc['status'] ] ?? $doc['status'] ); ?>
					</span>
				</div>
			<?php endforeach; ?>
		</div>
	</div>
	<?php endif; ?>

	<?php endif; /* has_fulfillment */ ?>

	<!-- ════════════ Detalhes do pedido (padrão WooCommerce) ════════════ -->
	<div class="gstore-view-order__details">
		<?php
		/**
		 * Informações do pedido.
		 */
		do_action( 'woocommerce_view_order', $order_id );
		?>
	</div>

</div>
